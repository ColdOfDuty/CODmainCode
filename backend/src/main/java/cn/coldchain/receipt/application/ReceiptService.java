package cn.coldchain.receipt.application;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import cn.coldchain.batch.application.BatchService;
import cn.coldchain.policy.application.PolicyService;
import cn.coldchain.alert.application.AlertService;
import cn.coldchain.trace.application.Assessment;
import cn.coldchain.alert.domain.ThermalRule;

@Service
public class ReceiptService {
    private final BatchService batchService;
    private final PolicyService policyService;
    private final AlertService alertService;
    private final Assessment assessment;

    public ReceiptService(BatchService batchService, PolicyService policyService, AlertService alertService, Assessment assessment) {
        this.batchService = batchService;
        this.policyService = policyService;
        this.alertService = alertService;
        this.assessment = assessment;
    }

    public Row receive(Actor a,String id,JsonNode n,String rid) {
        String tenant=a.tenantId();
        Row b=batchService.current(tenant,id,n,"ARRIVED");
        batchService.inspect(b,n);
        Row p=policyService.get(tenant,b.s("policyId"));
        List<String> risks=new ArrayList<>();
        if(!"INTACT".equals(field(n,"seal"))) risks.add("BROKEN_SEAL");
        double temp=number(n,"temperature");
        if(temp<p.d("minTemp") || temp>p.d("maxTemp")) risks.add("TEMPERATURE");
        for(Row stage:assessment.history(b)) {
            var stats=(ThermalRule.Stats)stage.get("stats");
            if(stats.coveragePct()<p.d("coveragePct")) risks.add("LOW_COVERAGE_"+stage.s("kind"));
            alertService.reconcile(b,stage,stats,rid);
        }
        if(alertService.pending(tenant,id)) risks.add("OPEN_ALERT");
        var signed=(com.fasterxml.jackson.databind.node.ObjectNode)n.deepCopy();
        signed.set("risks",parse(json(risks)));
        Row result=risks.isEmpty()?batchService.advance(a,b,"IN_CABINET","CABINET",field(n,"assetId"),signed,rid):
            batchService.advance(a,b,"WAIT_REVIEW",null,null,signed,rid);
        result.put("risks",risks);
        return result;
    }
    public Row review(Actor a,String id,JsonNode n,String rid) {
        Row b=batchService.current(a.tenantId(),id,n,"WAIT_REVIEW");
        field(n,"note");
        String decision=field(n,"decision");
        valid(Set.of("APPROVE","REJECT").contains(decision),"请明确裁决");
        boolean accept=decision.equals("APPROVE");
        return batchService.advance(a,b,accept?"IN_CABINET":"REJECTED",accept?"CABINET":"QUARANTINE",field(n,"assetId"),n,rid);
    }
    public Row complete(Actor a,String id,JsonNode n,String rid) {
        Row b=batchService.current(a.tenantId(),id,n,"IN_CABINET");
        return batchService.advance(a,b,"COMPLETED","END",null,n,rid);
    }
}
