package cn.coldchain.receipt.api;

import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;
import cn.coldchain.receipt.application.ReceiptService;

@RestController
@RequestMapping("/api/v1")
public class ReceiptController {
    private final Commands c;
    private final ReceiptService receiptService;

    public ReceiptController(Commands c, ReceiptService receiptService) {
        this.c = c;
        this.receiptService = receiptService;
    }


    @io.swagger.v3.oas.annotations.Operation(summary="门店验收")
    @PostMapping("/coldchain/batches/{id}/receipts")
    public Reply receive(@PathVariable String id,@RequestBody JsonNode n) {
        return c.write(n,()->receiptService.receive(c.user(),id,n,c.requestId()),"OPERATOR");
    }

    @io.swagger.v3.oas.annotations.Operation(summary="质控复核")
    @PostMapping("/coldchain/batches/{id}/receipts/review")
    public Reply review(@PathVariable String id,@RequestBody JsonNode n) {
        return c.write(n,()->receiptService.review(c.user(),id,n,c.requestId()),"QC");
    }

    @io.swagger.v3.oas.annotations.Operation(summary="出柜归档")
    @PostMapping("/coldchain/batches/{id}/complete")
    public Reply complete(@PathVariable String id,@RequestBody JsonNode n) {
        return c.write(n,()->receiptService.complete(c.user(),id,n,c.requestId()),"OPERATOR");
    }
}
