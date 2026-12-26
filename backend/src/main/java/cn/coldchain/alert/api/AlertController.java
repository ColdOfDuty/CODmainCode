package cn.coldchain.alert.api;

import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;
import cn.coldchain.alert.application.AlertService;

@RestController
@RequestMapping("/api/v1")
public class AlertController {
    private final Commands c;
    private final AlertService alertService;

    public AlertController(Commands c, AlertService alertService) {
        this.c = c;
        this.alertService = alertService;
    }


    @io.swagger.v3.oas.annotations.Operation(summary="告警及处置记录")
    @GetMapping("/alerts")
    public Reply list() {
        String t=c.user().tenantId();
        return c.ok(alertService.list(t,null));
    }

    @io.swagger.v3.oas.annotations.Operation(summary="告警处置")
    @PostMapping("/alerts/{id}/actions")
    public Reply act(@PathVariable String id,@RequestBody JsonNode n) {
        return c.write(n,()->alertService.act(c.user(),id,n,c.requestId()),"OPERATOR","QC");
    }
}
