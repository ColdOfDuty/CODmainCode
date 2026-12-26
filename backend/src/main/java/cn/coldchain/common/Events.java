package cn.coldchain.common;

import java.util.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import org.springframework.scheduling.annotation.Scheduled;

@Service
public class Events {
    private final Db db;
    private final org.springframework.kafka.core.KafkaTemplate<String,String> kafka;

    public Events(Db db, org.springframework.kafka.core.KafkaTemplate<String,String> kafka) {
        this.db = db;
        this.kafka = kafka;
    }

    public static final String ACCEPTED="cod.iot.telemetry.accepted", STORED="cod.iot.telemetry.stored",
        STAGE="cod.cc.batch.stage.changed", ALERT="cod.alert.lifecycle.changed", REPORT="cod.trace.report.revised";
    public record Event(String eventId,String eventType,String schemaVersion,String requestId,String tenantId,String occurredAt,Object payload) {}
    public Event event(String topic,String tenant,String requestId,Object payload) {
        return new Event(id(),topic,"1.0",requestId,tenant,now(),payload);
    }
    public void queue(String topic,String tenant,String key,String requestId,Object data) {
        db.run("insert into sys_tx_outbox(topic,routeKey,body) values(?,?,?)",topic,key,json(event(topic,tenant,requestId,data)));
    }
    public void send(String topic,String key,String message) {
        try { kafka.send(topic,key,message).get(10,java.util.concurrent.TimeUnit.SECONDS); }
        catch(Exception e) { throw new Fault(503,"KAFKA_UNAVAILABLE","消息未确认，请使用原编号重试"); }
    }
    @Scheduled(fixedDelay=200)
    public void publish() {
        for(Row r:db.list("select * from sys_tx_outbox where sent=0 order by id limit 100")) {
            send(r.s("topic"),r.s("routeKey"),r.s("body"));
            db.run("update sys_tx_outbox set sent=1 where id=?",r.get("id"));
        }
    }
    public boolean first(String consumer,JsonNode event) {
        return db.run("insert ignore into sys_consumed values(?,?)",consumer,field(event,"eventId"))==1;
    }
    public List<Row> failures(String tenant) {
        return db.list("select id,topic,routeKey,reason,createdAt,replayed from sys_failure where tenantId=?",tenant);
    }
    public Object replay(String tenant,String id) {
        var row=db.one("select * from sys_failure where id=? and tenantId=? for update",id,tenant);
        state(row.i("replayed")==0);
        db.run("insert into sys_tx_outbox(topic,routeKey,body) values(?,?,?)",row.s("topic"),row.s("routeKey"),row.s("body"));
        db.run("update sys_failure set replayed=1 where id=?",id);
        return Map.of("queued",true);
    }
}
