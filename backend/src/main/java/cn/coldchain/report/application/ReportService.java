package cn.coldchain.report.application;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import cn.coldchain.batch.application.BatchService;
import cn.coldchain.trace.application.TraceService;
import org.springframework.kafka.annotation.KafkaListener;

@Service
public class ReportService {
    private final Db db;
    private final BatchService batchService;
    private final TraceService traceService;
    private final Events events;

    public ReportService(Db db, BatchService batchService, TraceService traceService, Events events) {
        this.db = db;
        this.batchService = batchService;
        this.traceService = traceService;
        this.events = events;
    }

    private static final String COLS="reportId,batchId,revision,createdAt,sha256";
    public List<Row> list(String t,String batch) {
        return db.list("select "+COLS+" from cc_trace_report where tenantId=? and batchId=? order by revision desc",t,batch);
    }
    public Object trace(String t,String code) {
        var b=batchService.byCode(t,code);
        var data=new LinkedHashMap<>(traceService.snapshot(b));
        data.put("reports",list(t,b.s("batchId")));
        return data;
    }
    public Row generate(String t,String id,String rid,boolean automatic) {
        Row b=batchService.lock(t,id);
        var previous=db.list("select "+COLS+",fingerprint from cc_trace_report where tenantId=? and batchId=? order by revision desc limit 1",t,id);
        if(automatic && previous.isEmpty()) return null;
        var snapshot=traceService.snapshot(b);
        String fingerprint=digest(snapshot);
        if(automatic && previous.getFirst().s("fingerprint").equals(fingerprint)) return null;
        int revision=previous.isEmpty()?1:previous.getFirst().i("revision")+1;
        String report=id(),at=now();
        byte[] pdf=TracePdf.render(parse(json(snapshot)),revision,at);
        db.run("insert into cc_trace_report values(?,?,?,?,?,?,?,?,?)",report,t,id,revision,at,fingerprint,hash(pdf),json(snapshot),pdf);
        var metadata=list(t,id).getFirst();
        if(revision>1) events.queue(Events.REPORT,t,id,rid,metadata);
        return metadata;
    }
    @KafkaListener(topics=Events.STORED,groupId="cod-revision")
    @Transactional
    public void revise(String raw) {
        JsonNode e=parse(raw),p=e.path("payload");
        if(!events.first("revision",e)) return;
        String t=field(e,"tenantId");
        for(var stage:batchService.match(t,field(p,"probeId"),field(p,"sampledAt"))) {
            if(stage.get("endTime")!=null || p.path("isBackfill").asBoolean())
                generate(t,stage.s("batchId"),field(e,"requestId"),true);
        }
    }
    public byte[] download(String t,String report) {
        return (byte[])db.one("select pdf from cc_trace_report where tenantId=? and reportId=?",t,report).get("pdf");
    }
}
