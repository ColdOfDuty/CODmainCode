package cn.coldchain.telemetry.infrastructure;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Value;

@Service
public class TimeSeries {
    @Value("${cod.td}") String url;
    @Value("${cod.td-password}") String password;
    private final org.springframework.web.client.RestClient http=org.springframework.web.client.RestClient.create();

    private JsonNode sql(String command) {
        var response=http.post().uri(url+"/rest/sql").headers(h->h.setBasicAuth("root",password))
            .body(command).retrieve().body(JsonNode.class);
        if(response==null || response.path("code").asInt(-1)!=0)
            throw new IllegalStateException("TDengine: "+response);
        return response.path("data");
    }
    public boolean healthy() { return sql("select server_version()").size()==1; }
    private String model(String productId) {
        return "cod.m_"+productId.replace("-","")+"_v1";
    }
    public String empower(String productId) {
        sql("create database if not exists cod precision 'ms'");
        String name=model(productId);
        sql("create stable if not exists "+name+" (ts timestamp, msg varchar(64) primary key, recv timestamp, temp double, hum double, quality varchar(24), source_type varchar(16), door varchar(8), battery int, backfill bool) tags (device varchar(48))");
        return name;
    }
    // Identifiers come from product UUIDs. All text values are allowlisted at ingress.
    private String literal(String value) {
        valid(value.matches("[a-zA-Z0-9_.:-]{0,64}"),"传感器标识格式错误");
        return "'"+value+"'";
    }
    public void store(JsonNode p) {
        String device=field(p,"probeId");
        JsonNode m=p.get("measurements");
        sql("insert into cod.d_"+digest(device)+" using "+model(field(p,"productId"))+" tags ("+literal(device)+") values ("+
            ms(field(p,"sampledAt"))+","+literal(field(p,"messageId"))+","+ms(field(p,"receivedAt"))+","+
            number(m,"temperature")+","+number(m,"humidity")+","+literal(field(p,"quality"))+","+literal(field(p,"sourceType"))+","+
            literal(m.path("doorStatus").asText(""))+","+m.path("batteryPct").asInt(-1)+","+p.path("isBackfill").asBoolean()+")");
    }
    public List<Row> range(String product,String device,String start,String end) {
        long from=ms(start),to=ms(end);
        valid(from<to,"起始时间必须早于结束时间");
        var data=sql("select cast(ts as bigint),msg,cast(recv as bigint),temp,hum,quality,source_type,door,battery,backfill from "+model(product)+
            " where device="+literal(device)+" and ts>="+from+" and ts<"+to+" order by ts,msg");
        List<Row> samples=new ArrayList<>();
        for(JsonNode d:data) {
            Row row=new Row();
            row.put("deviceId",device); row.put("sampledAt",iso(d.get(0).asLong()));
            row.put("messageId",d.get(1).asText()); row.put("receivedAt",iso(d.get(2).asLong()));
            row.put("temperature",d.get(3).asDouble()); row.put("humidity",d.get(4).asDouble());
            row.put("quality",d.get(5).asText()); row.put("sourceType",d.get(6).asText());
            if(!d.get(7).asText().isEmpty()) row.put("doorStatus",d.get(7).asText());
            if(d.get(8).asInt()>=0) row.put("batteryPct",d.get(8).asInt());
            row.put("isBackfill",d.get(9).asBoolean());
            samples.add(row);
        }
        return samples;
    }
}
