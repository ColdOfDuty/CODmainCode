package cn.coldchain.config;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import org.springframework.context.annotation.Bean;

@org.springframework.context.annotation.Configuration
public class KafkaConfig {
    private final Db db;

    public KafkaConfig(Db db) {
        this.db = db;
    }

    @Bean
    public org.springframework.kafka.core.KafkaAdmin.NewTopics topics() {
        return new org.springframework.kafka.core.KafkaAdmin.NewTopics(
            List.of(Events.ACCEPTED,Events.STORED,Events.STAGE,Events.ALERT,Events.REPORT).stream()
                .map(t->org.springframework.kafka.config.TopicBuilder.name(t).partitions(3).replicas(1).build())
                .toArray(org.apache.kafka.clients.admin.NewTopic[]::new));
    }
    @Bean
    public org.springframework.kafka.listener.DefaultErrorHandler kafkaErrors() {
        return new org.springframework.kafka.listener.DefaultErrorHandler((r,e)->{
            String body=r.value().toString();
            String reason=org.springframework.core.NestedExceptionUtils.getMostSpecificCause(e).toString();
            db.run("insert into sys_failure values(?,?,?,?,?,?,?,0)",id(),parse(body).path("tenantId").asText(),
                r.topic(),r.key(),body,reason.substring(0,Math.min(reason.length(),600)),now());
        },new org.springframework.util.backoff.FixedBackOff(1000,3));
    }
}
