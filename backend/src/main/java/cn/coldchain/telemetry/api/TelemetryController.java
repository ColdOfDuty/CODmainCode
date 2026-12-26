package cn.coldchain.telemetry.api;

import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;
import cn.coldchain.telemetry.application.TelemetryService;

@RestController
@RequestMapping("/api/v1")
public class TelemetryController {
    private final Commands c;
    private final TelemetryService telemetryService;

    public TelemetryController(Commands c, TelemetryService telemetryService) {
        this.c = c;
        this.telemetryService = telemetryService;
    }


    @io.swagger.v3.oas.annotations.Operation(summary="历史采样")
    @PostMapping("/tdengine/telemetry/range")
    public Reply range(@RequestBody JsonNode n) {
        String t=c.user().tenantId();
        return c.ok(telemetryService.range(t,field(n,"deviceId"),field(n,"startTime"),field(n,"endTime")));
    }
}
