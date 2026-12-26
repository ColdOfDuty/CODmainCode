package cn.coldchain.ingest.infrastructure;

import java.util.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import cn.coldchain.ingest.application.IngestService;
import org.eclipse.paho.client.mqttv3.*;

@Service
public class MqttBridge {
    private final IngestService ingestService;

    public MqttBridge(IngestService ingestService) {
        this.ingestService = ingestService;
    }

    @Value("${cod.mqtt}") String url;
    @Value("${cod.bridge}") String secret;
    private volatile MqttClient client;
    private final org.slf4j.Logger log=org.slf4j.LoggerFactory.getLogger(getClass());
    public boolean connected() { return client!=null && client.isConnected(); }

    @Scheduled(fixedDelay=4000)
    public synchronized void connect() {
        if(connected()) return;
        try {
            if(client==null) client=new MqttClient(url,"cod-api",new org.eclipse.paho.client.mqttv3.persist.MemoryPersistence());
            var opts=new MqttConnectOptions();
            opts.setConnectionTimeout(5);
            opts.setUserName("_bridge"); opts.setPassword(secret.toCharArray());
            client.connect(opts);
            client.subscribe("/v1/devices/+/datas",1,(topic,m)-> {
                String device=topic.split("/")[3],msg="";
                Object ack;
                try {
                    JsonNode n=parse(new String(m.getPayload(),java.nio.charset.StandardCharsets.UTF_8));
                    valid(n.isObject(),"MQTT 每次只允许一条报文");
                    msg=n.path("messageId").asText();
                    ack=ingestService.receive(n,device,id());
                } catch(Fault e) { ack=Map.of("messageId",msg,"code",e.status,"errorCode",e.code); }
                catch(Exception e) { log.error("MQTT ingest",e); ack=Map.of("messageId",msg,"code",503); }
                client.publish(topic+"Ack",json(ack).getBytes(java.nio.charset.StandardCharsets.UTF_8),1,false);
            });
        } catch(Exception e) { log.warn("MQTT connection: {}",e.toString()); shutdown(); }
    }
    @jakarta.annotation.PreDestroy public synchronized void shutdown() {
        if(client==null) return;
        try { client.disconnectForcibly(); client.close(); } catch(Exception ignored) { }
        client=null;
    }
}
