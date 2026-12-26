package cn.coldchain.trace.application;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import org.springframework.stereotype.Service;
import cn.coldchain.batch.application.BatchService;
import cn.coldchain.policy.application.PolicyService;
import cn.coldchain.alert.application.AlertService;

@Service
public class TraceService {
    private final BatchService batchService;
    private final PolicyService policyService;
    private final Assessment assessment;
    private final AlertService alertService;

    public TraceService(BatchService batchService, PolicyService policyService, Assessment assessment, AlertService alertService) {
        this.batchService = batchService;
        this.policyService = policyService;
        this.assessment = assessment;
        this.alertService = alertService;
    }

    public Map<String,Object> snapshot(Row b) {
        String t=b.s("tenantId"),id=b.s("batchId");
        return Map.of("batch",b,"policy",policyService.get(t,b.s("policyId")),
            "stages",assessment.history(b),"timeline",batchService.timeline(t,id),"alerts",alertService.list(t,id));
    }
}
