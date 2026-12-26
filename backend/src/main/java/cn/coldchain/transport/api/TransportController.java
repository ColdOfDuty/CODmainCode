package cn.coldchain.transport.api;

import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;
import cn.coldchain.transport.application.TransportService;

@RestController
@RequestMapping("/api/v1")
public class TransportController {
    private final Commands c;
    private final TransportService transportService;

    public TransportController(Commands c, TransportService transportService) {
        this.c = c;
        this.transportService = transportService;
    }


    @io.swagger.v3.oas.annotations.Operation(summary="入库或装车")
    @PostMapping("/coldchain/batches/{id}/handoffs")
    public Reply handoff(@PathVariable String id,@RequestBody JsonNode n) {
        return c.write(n,()->transportService.handoff(c.user(),id,n,c.requestId()),"OPERATOR");
    }

    @io.swagger.v3.oas.annotations.Operation(summary="运输记录")
    @GetMapping("/coldchain/trips")
    public Reply list() {
        String t=c.user().tenantId();
        return c.ok(transportService.list(t));
    }

    @io.swagger.v3.oas.annotations.Operation(summary="创建运输任务")
    @PostMapping("/coldchain/trips")
    public Reply create(@RequestBody JsonNode n) {
        String t=c.user().tenantId();
        return c.write(n,()->transportService.create(t,n),"OPERATOR");
    }

    @io.swagger.v3.oas.annotations.Operation(summary="发车或到店")
    @PostMapping("/coldchain/trips/{id}/events")
    public Reply change(@PathVariable String id,@RequestBody JsonNode n) {
        return c.write(n,()->transportService.change(c.user(),id,n,c.requestId()),"OPERATOR");
    }
}
