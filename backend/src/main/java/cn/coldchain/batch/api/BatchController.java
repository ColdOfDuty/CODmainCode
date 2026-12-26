package cn.coldchain.batch.api;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;
import cn.coldchain.batch.application.BatchService;

@RestController
@RequestMapping("/api/v1")
public class BatchController {
    private final Commands c;
    private final BatchService batchService;

    public BatchController(Commands c, BatchService batchService) {
        this.c = c;
        this.batchService = batchService;
    }


    @io.swagger.v3.oas.annotations.Operation(summary="批次列表")
    @GetMapping("/coldchain/batches")
    public Reply list() {
        String t=c.user().tenantId();
        return c.ok(batchService.list(t));
    }

    @io.swagger.v3.oas.annotations.Operation(summary="创建批次")
    @PostMapping("/coldchain/batches")
    public Reply create(@RequestBody JsonNode n) {
        String t=c.user().tenantId();
        return c.write(n,()->batchService.create(t,n),"OPERATOR");
    }

    @io.swagger.v3.oas.annotations.Operation(summary="批次及阶段")
    @GetMapping("/coldchain/batches/{id}")
    public Reply detail(@PathVariable String id) {
        String t=c.user().tenantId();
        return c.ok(Map.of("batch",batchService.get(t,id),"stages",batchService.stages(t,id),"timeline",batchService.timeline(t,id)));
    }
}
