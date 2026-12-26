package cn.coldchain.device.api;

import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;
import cn.coldchain.device.application.DeviceService;

@RestController
@RequestMapping("/api/v1")
public class DeviceController {
    private final Commands c;
    private final DeviceService deviceService;

    public DeviceController(Commands c, DeviceService deviceService) {
        this.c = c;
        this.deviceService = deviceService;
    }


    @io.swagger.v3.oas.annotations.Operation(summary="设备列表与影子")
    @GetMapping("/iot/device")
    public Reply list() {
        String t=c.user().tenantId();
        return c.ok(deviceService.list(t));
    }

    @io.swagger.v3.oas.annotations.Operation(summary="登记设备")
    @PostMapping("/iot/device")
    public Reply create(@RequestBody JsonNode n) {
        String t=c.user().tenantId();
        return c.write(n,()->deviceService.create(t,n),"ADMIN");
    }

    @io.swagger.v3.oas.annotations.Operation(summary="设备影子")
    @GetMapping("/iot/shadow/{deviceId}")
    public Reply shadow(@PathVariable String deviceId) {
        String t=c.user().tenantId();
        return c.ok(deviceService.shadow(t,deviceId));
    }
}
