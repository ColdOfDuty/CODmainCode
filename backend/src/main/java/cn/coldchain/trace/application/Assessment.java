package cn.coldchain.trace.application;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import org.springframework.stereotype.Service;
import cn.coldchain.telemetry.application.TelemetryService;
import cn.coldchain.batch.application.BatchService;
import cn.coldchain.policy.application.PolicyService;
import cn.coldchain.alert.domain.ThermalRule;

@Service
public class Assessment {
    private final TelemetryService telemetryService;
    private final BatchService batchService;
    private final PolicyService policyService;

    public Assessment(TelemetryService telemetryService, BatchService batchService, PolicyService policyService) {
        this.telemetryService = telemetryService;
        this.batchService = batchService;
        this.policyService = policyService;
    }

    public ThermalRule.Stats evaluate(String t,Row stage,Row p,String until,List<Row> all) {
        String from=stage.s("startTime"),to=stage.s("endTime")==null?until:stage.s("endTime");
        List<List<ThermalRule.Sample>> probes=new ArrayList<>();
        for(String d:batchService.probes(stage.s("stageId"))) {
            List<Row> data=ms(to)>ms(from)?telemetryService.range(t,d,from,to):List.of();
            all.addAll(data);
            probes.add(data.stream().map(s->new ThermalRule.Sample(ms(s.s("sampledAt")),s.d("temperature"),"VALID".equals(s.s("quality")))).toList());
        }
        return ThermalRule.evaluate(ms(from),ms(to),probes,new ThermalRule.Limits(p.d("minTemp"),p.d("maxTemp"),
            p.i("maxGapSec")*1000L,p.i("durationSec")*1000L,p.i("recoverSec")*1000L));
    }
    public List<Row> history(Row b) {
        String t=b.s("tenantId"),until=now();
        var p=policyService.get(t,b.s("policyId"));
        var stages=batchService.stages(t,b.s("batchId"));
        for(Row s:stages) {
            List<Row> samples=new ArrayList<>();
            s.put("stats",evaluate(t,s,p,until,samples));
            s.put("samples",samples);
        }
        return stages;
    }
}
