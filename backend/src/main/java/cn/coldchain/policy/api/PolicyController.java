package cn.coldchain.policy.api;

import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;
import cn.coldchain.policy.application.PolicyService;

@RestController
@RequestMapping("/api/v1")
public class PolicyController {
    private final Commands c;
    private final PolicyService policyService;

    public PolicyController(Commands c, PolicyService policyService) {
        this.c = c;
        this.policyService = policyService;
    }


    @io.swagger.v3.oas.annotations.Operation(summary="策略列表")
    @GetMapping("/coldchain/policies")
    public Reply list() {
        String t=c.user().tenantId();
        return c.ok(policyService.list(t));
    }

    @io.swagger.v3.oas.annotations.Operation(summary="发布策略")
    @PostMapping("/coldchain/policies")
    public Reply publish(@RequestBody JsonNode n) {
        String t=c.user().tenantId();
        return c.write(n,()->policyService.publish(t,n),"QC");
    }
}
