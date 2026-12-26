package cn.coldchain.telemetry.application;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import cn.coldchain.device.application.DeviceService;
import cn.coldchain.telemetry.infrastructure.TimeSeries;
import org.springframework.kafka.annotation.KafkaListener;

@Service
public class TelemetryService {
    private final DeviceService deviceService;
    private final TimeSeries timeSeries;
    private final Events events;
    private final org.springframework.data.redis.core.StringRedisTemplate redis;

    public TelemetryService(DeviceService deviceService, TimeSeries timeSeries, Events events, org.springframework.data.redis.core.StringRedisTemplate redis) {
        this.deviceService = deviceService;
        this.timeSeries = timeSeries;
        this.events = events;
        this.redis = redis;
    }

    private static final org.springframework.data.redis.core.script.DefaultRedisScript<Long> UPDATE =
        new org.springframework.data.redis.core.script.DefaultRedisScript<>("""
            local old=redis.call('GET',KEYS[1])
            if not old or cjson.decode(old).sampledAt < ARGV[1] then
              redis.call('SET',KEYS[1],ARGV[2])
              return 1
            end
            return 0
            """,Long.class);

    @KafkaListener(topics=Events.ACCEPTED,groupId="cod-storage")
    @Transactional
    public void persist(String value) {
        var event=parse(value);
        if(!events.first("storage",event)) return;
        var p=event.get("payload");
        timeSeries.store(p);
        String key=field(p,"probeId");
        if("VALID".equals(field(p,"quality")) && !p.path("isBackfill").asBoolean())
            redis.execute(UPDATE,List.of("cod:shadow:"+key),field(p,"sampledAt"),json(p));
        events.queue(Events.STORED,field(event,"tenantId"),key,field(event,"requestId"),p);
    }
    public List<Row> range(String t,String device,String from,String to) {
        var d=deviceService.get(t,device);
        return timeSeries.range(d.s("productId"),d.s("deviceId"),from,to);
    }
}
