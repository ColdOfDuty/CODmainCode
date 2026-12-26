package cn.coldchain.ingest.application;

import java.time.*;
import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import cn.coldchain.device.application.DeviceService;
import cn.coldchain.product.application.ProductService;

@Service
public class IngestService {
    private final Db db;
    private final DeviceService deviceService;
    private final ProductService productService;
    private final Events events;
    private final org.springframework.transaction.support.TransactionTemplate tx;

    public IngestService(Db db, DeviceService deviceService, ProductService productService, Events events, org.springframework.transaction.support.TransactionTemplate tx) {
        this.db = db;
        this.deviceService = deviceService;
        this.productService = productService;
        this.events = events;
        this.tx = tx;
    }

    public Object receive(JsonNode body,String device,String requestId) {
        if(!body.isArray()) return item(body,device,requestId);
        valid(body.size()>0 && body.size()<=200,"每批允许 1 至 200 条报文");
        List<Object> results=new ArrayList<>();
        for(var n:body) {
            try { results.add(item(n,device,requestId)); }
            catch(Fault e) { results.add(Map.of("messageId",n.path("messageId").asText(),"code",e.status,"errorCode",e.code,"msg",e.getMessage())); }
        }
        return results;
    }
    private Object item(JsonNode n,String device,String requestId) {
        try { return tx.execute(status->accept(n,device,requestId)); }
        catch(Fault e) {
            db.run("insert into iot_invalid(reason,body,createdAt) values(?,?,?)",e.code,json(n),now());
            throw e;
        }
    }
    private Object accept(JsonNode n,String device,String requestId) {
        String msg=field(n,"messageId"),child=n.path("subDeviceId").asText("");
        check(device.equals(field(n,"deviceId")),403,"DEVICE_MISMATCH","上报设备与认证设备不一致");
        valid(msg.matches("[a-zA-Z0-9_.:-]{1,64}") && "1.0".equals(field(n,"schemaVersion")),"编号或模型版本错误");
        valid(n.path("isBackfill").isBoolean() && Set.of("SIMULATOR","DEVICE").contains(field(n,"sourceType")),"来源或补传标志错误");
        var probe=deviceService.probe(device,child);
        String t=probe.s("tenantId"),key=probe.s("deviceId");
        Row model=productService.get(t,probe.s("productId"));
        var m=n.path("measurements");
        double temp=number(m,"temperature"),hum=number(m,"humidity");
        valid(temp>=model.d("minTemp") && temp<=model.d("maxTemp") && hum>=0 && hum<=100,"超出物模型量程");
        valid(!m.has("doorStatus") || Set.of("OPEN","CLOSED").contains(field(m,"doorStatus")),"门磁状态错误");
        valid(!m.has("batteryPct") || (m.path("batteryPct").isInt() && number(m,"batteryPct")>=0 && number(m,"batteryPct")<=100),"电量错误");
        long at;
        try { at=ms(field(n,"sampledAt")); } catch(DateTimeException e) { throw new Fault(400,"INVALID_TIME","采样时间错误"); }
        valid(at>0,"时间超出范围");
        String quality=at>System.currentTimeMillis()+300000?"CLOCK_DRIFT":at>=ms(probe.s("validUntil"))?"UNCALIBRATED":"VALID";
        var p=(com.fasterxml.jackson.databind.node.ObjectNode)n.deepCopy();
        p.retain("deviceId","subDeviceId","messageId","sampledAt","schemaVersion","sourceType","measurements","isBackfill");
        ((com.fasterxml.jackson.databind.node.ObjectNode)p.get("measurements")).retain("temperature","humidity","batteryPct","doorStatus");
        p.put("probeId",key).put("quality",quality).put("productId",probe.s("productId")).put("receivedAt",now()).put("sampledAt",iso(at));
        var event=events.event(Events.ACCEPTED,t,requestId,p);
        String fingerprint=digest(new com.fasterxml.jackson.databind.ObjectMapper().convertValue(n,Map.class));
        db.run("insert into iot_message values(?,?,?,?,?) on duplicate key update eventId=eventId",device,child,msg,fingerprint,event.eventId());
        var r=db.one("select * from iot_message where deviceId=? and subDeviceId=? and messageId=? for update",device,child,msg);
        check(fingerprint.equals(r.s("fingerprint")),409,"MESSAGE_CONFLICT","消息编号重复且内容不同");
        boolean duplicate=!r.s("eventId").equals(event.eventId());
        if(!duplicate) events.send(Events.ACCEPTED,key,json(event));
        return Map.of("messageId",msg,"eventId",r.s("eventId"),"code",200,"duplicate",duplicate,"quality",quality);
    }
}
