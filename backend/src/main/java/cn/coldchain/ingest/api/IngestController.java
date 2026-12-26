package cn.coldchain.ingest.api;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;
import org.springframework.beans.factory.annotation.Value;
import cn.coldchain.ingest.application.IngestService;
import cn.coldchain.device.application.DeviceService;

@RestController
@RequestMapping("/api/v1")
public class IngestController {
    private final IngestService ingestService;
    private final DeviceService deviceService;
    private final Commands c;

    public IngestController(IngestService ingestService, DeviceService deviceService, Commands c) {
        this.ingestService = ingestService;
        this.deviceService = deviceService;
        this.c = c;
    }

    @Value("${cod.bridge}") String bridge;
    @io.swagger.v3.oas.annotations.Hidden
    @PostMapping("/iot/connect")
    public Reply connect(@RequestHeader("X-Bridge") String key,@RequestBody JsonNode n) {
        check(bridge.equals(key),403,"FORBIDDEN","网关身份错误");
        deviceService.authenticate(field(n,"deviceId"),field(n,"secret"));
        return c.ok(Map.of("allowed",true));
    }
    @PostMapping("/iot/telemetry")
    public Reply report(@RequestHeader("X-Device-Id") String device,@RequestHeader("X-Device-Secret") String secret,@RequestBody JsonNode n) {
        deviceService.authenticate(device,secret);
        return c.ok(ingestService.receive(n,device,c.requestId()));
    }
}
