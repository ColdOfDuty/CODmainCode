package cn.coldchain.batch.application;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import cn.coldchain.asset.application.AssetService;
import cn.coldchain.policy.application.PolicyService;

@Service
public class BatchService {
    private final Db db;
    private final AssetService assetService;
    private final PolicyService policyService;
    private final Events events;

    public BatchService(Db db, AssetService assetService, PolicyService policyService, Events events) {
        this.db = db;
        this.assetService = assetService;
        this.policyService = policyService;
        this.events = events;
    }

    public List<Row> list(String t) { return db.list("select * from cc_batch where tenantId=? order by createdAt desc",t); }
    public Row get(String t,String id) { return db.one("select * from cc_batch where tenantId=? and batchId=?",t,id); }
    public Row byCode(String t,String code) { return db.one("select * from cc_batch where tenantId=? and traceCode=?",t,code); }
    public Row lock(String t,String id) { return db.one("select * from cc_batch where tenantId=? and batchId=? for update",t,id); }
    public Row current(String t,String id,JsonNode body,String required) {
        var b=lock(t,id);
        valid(body.path("version").isInt(),"请提供批次版本");
        check(body.get("version").asInt()==b.i("version"),409,"BATCH_VERSION_CONFLICT","批次版本已变化，请刷新后重试");
        state(required.equals(b.s("status")));
        return b;
    }
    public Row create(String t,JsonNode n) {
        String policy=policyService.get(t,field(n,"policyId")).s("policyId"),id=id();
        db.run("insert into cc_batch values(?,?,?,?,?,?,'CREATED',0,?)",id,t,field(n,"name"),count(n,"quantity"),policy,"COD-"+id,now());
        return get(t,id);
    }
    public List<Row> stages(String t,String id) {
        get(t,id);
        var stages=db.list("select * from cc_batch_stage where batchId=? order by startTime",id);
        for(var stage:stages)
            stage.put("probes",probes(stage.s("stageId")));
        return stages;
    }
    public List<String> probes(String stage) {
        return db.list("select deviceId from cc_stage_probe where stageId=? order by deviceId",stage).stream().map(r->r.s("deviceId")).toList();
    }
    public List<Row> timeline(String t,String id) {
        get(t,id);
        var rows=db.list("select * from cc_handoff_receipt where batchId=? order by createdAt",id);
        rows.forEach(r->r.put("details",parse(r.s("details"))));
        return rows;
    }
    public List<Row> match(String t,String device,String time) {
        return db.list("""
            select s.*,b.tenantId,b.policyId from cc_batch_stage s join cc_batch b using(batchId)
            join cc_stage_probe p using(stageId) where b.tenantId=? and p.deviceId=?
            and s.startTime<=? and (s.endTime is null or s.endTime>?) order by s.batchId
            """,t,device,time,time);
    }
    public Row advance(Actor a,Row b,String next,String kind,String asset,JsonNode evidence,String rid) {
        String at=now(),id=b.s("batchId");
        if(kind!=null) {
            db.run("update cc_batch_stage set live=null,endTime=? where batchId=? and live=1",at,id);
            if(!kind.equals("END")) {
                var probes=assetService.probes(a.tenantId(),asset,kind,at);
                String stage=id();
                db.run("insert into cc_batch_stage values(?,?,?,?,?,null,1)",stage,id,asset,kind,at);
                for(Row p:probes) db.run("insert into cc_stage_probe values(?,?)",stage,p.s("deviceId"));
            }
        }
        db.run("insert into cc_handoff_receipt values(?,?,?,?,?,?)",id(),id,next,json(evidence),a.username(),at);
        state(db.run("update cc_batch set status=?,version=version+1 where batchId=? and version=?",next,id,b.i("version"))==1);
        var updated=get(a.tenantId(),id);
        events.queue(Events.STAGE,a.tenantId(),id,rid,updated);
        return updated;
    }
    public void inspect(Row b,JsonNode n) {
        valid(count(n,"quantity")==b.i("quantity"),"交接数量与批次不符");
        valid(Math.abs(number(n,"temperature"))<=150,"交接温度无效");
        valid(Set.of("INTACT","BROKEN").contains(field(n,"seal")),"封签状态错误");
    }
}
