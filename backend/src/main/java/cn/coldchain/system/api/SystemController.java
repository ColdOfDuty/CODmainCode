package cn.coldchain.system.api;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import org.springframework.web.bind.annotation.*;
import cn.coldchain.telemetry.infrastructure.TimeSeries;
import cn.coldchain.ingest.infrastructure.MqttBridge;

@RestController
@RequestMapping("/api/v1")
public class SystemController {
    private final Commands c;
    private final Db db;
    private final Events events;
    private final TimeSeries timeSeries;
    private final MqttBridge mqttBridge;
    private final org.springframework.data.redis.core.StringRedisTemplate redis;
    private final org.springframework.kafka.core.KafkaAdmin admin;

    public SystemController(Commands c, Db db, Events events, TimeSeries timeSeries, MqttBridge mqttBridge, org.springframework.data.redis.core.StringRedisTemplate redis, org.springframework.kafka.core.KafkaAdmin admin) {
        this.c = c;
        this.db = db;
        this.events = events;
        this.timeSeries = timeSeries;
        this.mqttBridge = mqttBridge;
        this.redis = redis;
        this.admin = admin;
    }


    @io.swagger.v3.oas.annotations.Operation(summary="操作日志")
    @GetMapping("/system/audit")
    public Reply list() {
        String t=c.user().tenantId();
        c.user().require("QC");
        return c.ok(db.list("select * from sys_audit where tenantId=? order by id desc limit 100",t));
    }

    @io.swagger.v3.oas.annotations.Operation(summary="消费异常")
    @GetMapping("/system/failures")
    public Reply failures() {
        String t=c.user().tenantId();
        c.user().require("ADMIN");
        return c.ok(events.failures(t));
    }

    @io.swagger.v3.oas.annotations.Operation(summary="重放失败消息")
    @PostMapping("/system/failures/{id}/replay")
    public Reply replay(@PathVariable String id) {
        String t=c.user().tenantId();
        return c.write(parse("{}"),()->events.replay(t,id),"ADMIN");
    }

    @io.swagger.v3.oas.annotations.Operation(summary="中间件状态")
    @GetMapping("/system/health")
    public Reply status() {
        return c.ok(health());
    }

    private boolean up(java.util.concurrent.Callable<Boolean> check) {
        try { return check.call(); } catch(Exception e) { return false; }
    }
    private Object health() {
        return Map.of("mysql",up(()->db.exists("select 1")), "tdengine",up(timeSeries::healthy),
            "redis",up(()->redis.hasKey("cod:session:"+requestToken())),
            "kafka",up(()->admin.describeTopics(Events.ACCEPTED).size()==1),"bifromq",mqttBridge.connected());
    }
    @org.springframework.beans.factory.annotation.Autowired jakarta.servlet.http.HttpServletRequest request;
    private Object requestToken() { return request.getAttribute("token"); }
}
