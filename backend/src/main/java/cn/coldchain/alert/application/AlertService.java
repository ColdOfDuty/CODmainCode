package cn.coldchain.alert.application;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import cn.coldchain.batch.application.BatchService;
import cn.coldchain.policy.application.PolicyService;
import cn.coldchain.trace.application.Assessment;
import cn.coldchain.alert.domain.ThermalRule;
import org.springframework.kafka.annotation.KafkaListener;

@Service
public class AlertService {
    private final Db db;
    private final Events events;
    private final BatchService batchService;
    private final PolicyService policyService;
    private final Assessment assessment;

    public AlertService(Db db, Events events, BatchService batchService, PolicyService policyService, Assessment assessment) {
        this.db = db;
        this.events = events;
        this.batchService = batchService;
        this.policyService = policyService;
        this.assessment = assessment;
    }

    public List<Row> list(String tenant,String batch) {
        var rows=batch==null?db.list("select * from cc_alert where tenantId=? order by triggeredAt desc",tenant):
            db.list("select * from cc_alert where tenantId=? and batchId=? order by triggeredAt",tenant,batch);
        for(Row row:rows) row.put("actions",db.list("select * from cc_alert_action where alertId=? order by createdAt",row.s("alertId")));
        return rows;
    }
    public boolean pending(String t,String batch) {
        return db.exists("select 1 from cc_alert where tenantId=? and batchId=? and live=1",t,batch);
    }
    private void notifyChange(String alert,String rid) {
        var row=db.one("select * from cc_alert where alertId=?",alert);
        events.queue(Events.ALERT,row.s("tenantId"),row.s("batchId"),rid,row);
    }
    @KafkaListener(topics=Events.STORED,groupId="cod-rule")
    @Transactional
    public void evaluate(String message) {
        var e=parse(message);
        if(!events.first("rules",e)) return;
        String t=field(e,"tenantId"),rid=field(e,"requestId");
        var p=e.get("payload");
        for(Row s:batchService.match(t,field(p,"probeId"),field(p,"sampledAt"))) {
            var b=batchService.lock(t,s.s("batchId"));
            var policy=policyService.get(t,b.s("policyId"));
            var stats=assessment.evaluate(t,s,policy,now(),new ArrayList<>());
            reconcile(b,s,stats,rid);
        }
    }
    public void reconcile(Row b,Row s,ThermalRule.Stats stats,String rid) {
        if(stats.triggered()==null) return;
        String stage=s.s("stageId"),trigger=iso(stats.triggered());
        var rows=db.list("select * from cc_alert where stageId=? order by triggeredAt desc limit 1 for update",stage);
        if(!rows.isEmpty() && rows.getFirst().get("live")==null) {
            // Late readings may move the threshold crossing inside an already adjudicated episode.
            Row closed=rows.getFirst();
            String boundary=closed.s("recoveredAt")!=null?closed.s("recoveredAt"):closed.s("triggeredAt");
            if(trigger.compareTo(boundary)<=0) return;
        }
        String alert;
        boolean active=!rows.isEmpty() && rows.getFirst().get("live")!=null;
        if(active) {
            alert=rows.getFirst().s("alertId");
            db.run("update cc_alert set peak=?,overMs=? where alertId=?",stats.maxTemp(),stats.overMs(),alert);
        } else {
            alert=id();
            db.run("insert into cc_alert values(?,?,?,?,'TEMPERATURE','SEVERE','OPEN',?,null,?,?,1)",
                alert,b.s("tenantId"),b.s("batchId"),stage,trigger,stats.maxTemp(),stats.overMs());
        }
        String recovered=stats.recovered()==null?null:iso(stats.recovered());
        if(!Objects.equals(active?rows.getFirst().s("recoveredAt"):null,recovered)) {
            db.run("update cc_alert set recoveredAt=?,status=case when ? is null and status='RETESTED' then 'HANDLED' else status end where alertId=?",recovered,recovered,alert);
            db.run("insert into cc_alert_action values(?,?,?,'system','温控规则',null,?)",id(),alert,
                recovered==null?"EXCEEDED_AGAIN":"RECOVERED_EVENT",recovered==null?trigger:recovered);
        }
        notifyChange(alert,rid);
    }
    public Object act(Actor actor,String alert,JsonNode n,String rid) {
        String t=actor.tenantId(),action=field(n,"action");
        var a=db.one("select * from cc_alert where tenantId=? and alertId=? for update",t,alert);
        String next=switch(action) {
            case "ACK" -> { state("OPEN".equals(a.s("status"))); yield "ACKED"; }
            case "HANDLE" -> { state("ACKED".equals(a.s("status"))); yield "HANDLED"; }
            case "RETEST" -> {
                state("HANDLED".equals(a.s("status")));
                double temp=number(n,"temperature");
                var p=policyService.get(t,batchService.get(t,a.s("batchId")).s("policyId"));
                valid(temp>=p.d("minTemp") && temp<=p.d("maxTemp"),"复测不合格");
                yield "RETESTED";
            }
            case "CLOSE" -> {
                actor.require("QC");
                state("RETESTED".equals(a.s("status")));
                boolean ended=batchService.stages(t,a.s("batchId")).stream().anyMatch(s->s.s("stageId").equals(a.s("stageId")) && s.get("endTime")!=null);
                state(ended || a.get("recoveredAt")!=null);
                yield "CLOSED";
            }
            default -> throw new Fault(400,"INVALID_ACTION","未知处置动作");
        };
        db.run("insert into cc_alert_action values(?,?,?,?,?,?,?)",id(),alert,action,actor.username(),field(n,"note"),
            action.equals("RETEST")?number(n,"temperature"):null,now());
        db.run("update cc_alert set status=?,live=? where alertId=?",next,next.equals("CLOSED")?null:1,alert);
        notifyChange(alert,rid);
        return db.one("select * from cc_alert where alertId=?",alert);
    }
}
