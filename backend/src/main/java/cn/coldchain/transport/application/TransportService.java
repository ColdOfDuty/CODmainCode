package cn.coldchain.transport.application;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import cn.coldchain.batch.application.BatchService;
import cn.coldchain.asset.application.AssetService;

@Service
public class TransportService {
    private final Db db;
    private final BatchService batchService;
    private final AssetService assetService;

    public TransportService(Db db, BatchService batchService, AssetService assetService) {
        this.db = db;
        this.batchService = batchService;
        this.assetService = assetService;
    }

    public List<Row> list(String t) {
        var rows=db.list("select * from cc_trip where tenantId=?",t);
        for(var r:rows) r.put("events",db.list("select * from cc_trip_event where tripId=? order by createdAt",r.s("tripId")));
        return rows;
    }
    public Row create(String t,JsonNode n) {
        Row b=batchService.current(t,field(n,"batchId"),n,"IN_WAREHOUSE");
        var asset=assetService.asset(t,field(n,"assetId"));
        valid(asset.s("kind").equals("TRUCK"),"请选择车厢");
        String trip=id();
        db.run("insert into cc_trip values(?,?,?,?,?,'READY')",trip,b.s("batchId"),t,asset.s("assetId"),field(n,"driver"));
        return db.one("select * from cc_trip where tripId=?",trip);
    }
    public Row handoff(Actor a,String id,JsonNode n,String rid) {
        String action=field(n,"action");
        boolean inbound=action.equals("INBOUND");
        valid(inbound || action.equals("LOAD"),"交接类型无效");
        Row b=batchService.current(a.tenantId(),id,n,inbound?"CREATED":"IN_WAREHOUSE");
        batchService.inspect(b,n);
        if(inbound) return batchService.advance(a,b,"IN_WAREHOUSE","WAREHOUSE",field(n,"assetId"),n,rid);
        valid(!field(n,"sender").equals(field(n,"receiver")) && field(n,"seal").equals("INTACT"),"装车需要双方确认且封签完好");
        var trip=db.one("select * from cc_trip where batchId=? and tenantId=? and status='READY'",id,a.tenantId());
        db.run("update cc_trip set status='LOADED' where tripId=?",trip.s("tripId"));
        return batchService.advance(a,b,"LOADED","TRUCK",trip.s("assetId"),n,rid);
    }
    public Row change(Actor a,String tripId,JsonNode n,String rid) {
        String action=field(n,"action");
        boolean depart=action.equals("DEPART");
        valid(depart || action.equals("ARRIVE"),"运输事件无效");
        var trip=db.one("select * from cc_trip where tripId=? and tenantId=?",tripId,a.tenantId());
        var b=batchService.current(a.tenantId(),trip.s("batchId"),n,depart?"LOADED":"IN_TRANSIT");
        String next=depart?"IN_TRANSIT":"ARRIVED";
        db.run("update cc_trip set status=? where tripId=?",next,tripId);
        db.run("insert into cc_trip_event values(?,?,?,?)",id(),tripId,action,now());
        return batchService.advance(a,b,next,null,null,n,rid);
    }
}
