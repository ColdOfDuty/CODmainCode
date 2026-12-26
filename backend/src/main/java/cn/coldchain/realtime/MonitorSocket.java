package cn.coldchain.realtime;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;

import org.springframework.web.socket.*;
import org.springframework.web.socket.config.annotation.*;
import org.springframework.kafka.annotation.KafkaListener;
import java.util.concurrent.ConcurrentHashMap;
import cn.coldchain.auth.AuthService;
import cn.coldchain.device.application.DeviceService;
import cn.coldchain.batch.application.BatchService;

@org.springframework.context.annotation.Configuration
@EnableWebSocket
public class MonitorSocket extends org.springframework.web.socket.handler.TextWebSocketHandler implements WebSocketConfigurer {
    private record Watch(String token,String tenant,String device,String batch) {}
    private final Map<WebSocketSession,Watch> watches=new ConcurrentHashMap<>();
    private final AuthService auth;
    private final DeviceService devices;
    private final BatchService batches;

    public MonitorSocket(AuthService auth,DeviceService devices,BatchService batches) {
        this.auth=auth; this.devices=devices; this.batches=batches;
    }
    @Override public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(this,"/ws/v1/monitor");
    }
    @Override public void handleTextMessage(WebSocketSession session,TextMessage message) throws Exception {
        try {
            var n=parse(message.getPayload());
            String token=field(n,"token"),t=auth.authenticate(token).tenantId();
            String d=n.path("deviceId").asText(""),b=n.path("batchId").asText("");
            if(!d.isEmpty()) devices.get(t,d);
            if(!b.isEmpty()) batches.get(t,b);
            valid(d.isEmpty() || b.isEmpty(),"请只选一种订阅范围");
            session.sendMessage(new TextMessage("{\"type\":\"READY\"}"));
            watches.put(session,new Watch(token,t,d,b));
        } catch(Exception ex) { session.close(CloseStatus.POLICY_VIOLATION); }
    }
    @Override public void afterConnectionClosed(WebSocketSession s,CloseStatus status) { watches.remove(s); }

    @KafkaListener(topics={Events.STORED,Events.STAGE,Events.ALERT,Events.REPORT},groupId="cod-websocket")
    public void push(String raw) {
        var e=parse(raw);
        var p=e.get("payload");
        String type=switch(field(e,"eventType")) {
            case Events.STORED -> "TELEMETRY_UPDATED";
            case Events.ALERT -> "ALERT_CHANGED";
            case Events.REPORT -> "REPORT_REVISED";
            default -> "WAIT_REVIEW".equals(p.path("status").asText())?"REVIEW_REQUIRED":"STAGE_CHANGED";
        };
        String tenant=field(e,"tenantId");
        String message=json(Map.of("type",type,"eventId",field(e,"eventId"),"timestamp",field(e,"occurredAt"),"data",p));
        watches.forEach((session,w)->{
            if(!w.tenant.equals(tenant)) return;
            if(!w.device.isEmpty() && !w.device.equals(p.path("probeId").asText())) return;
            if(!w.batch.isEmpty() && !w.batch.equals(p.path("batchId").asText())) {
                if(!p.has("probeId") || batches.match(tenant,field(p,"probeId"),field(p,"sampledAt")).stream()
                    .noneMatch(s->w.batch.equals(s.s("batchId")))) return;
            }
            try {
                auth.authenticate(w.token);
                synchronized(session) { session.sendMessage(new TextMessage(message)); }
            } catch(Exception ex) {
                watches.remove(session);
                try { session.close(CloseStatus.POLICY_VIOLATION); } catch(Exception ignored) {}
            }
        });
    }
}
