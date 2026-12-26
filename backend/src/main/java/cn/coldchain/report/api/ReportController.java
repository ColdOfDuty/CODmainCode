package cn.coldchain.report.api;

import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;
import cn.coldchain.report.application.ReportService;

@RestController
@RequestMapping("/api/v1")
public class ReportController {
    private final Commands c;
    private final ReportService reportService;

    public ReportController(Commands c, ReportService reportService) {
        this.c = c;
        this.reportService = reportService;
    }


    @io.swagger.v3.oas.annotations.Operation(summary="批次追溯")
    @GetMapping("/trace/{traceCode}")
    public Reply trace(@PathVariable String traceCode) {
        String t=c.user().tenantId();
        return c.ok(reportService.trace(t,traceCode));
    }

    @io.swagger.v3.oas.annotations.Operation(summary="生成报告")
    @PostMapping("/reports/generate")
    public Reply generate(@RequestBody JsonNode n) {
        String t=c.user().tenantId();
        return c.write(n,()->reportService.generate(t,field(n,"batchId"),c.requestId(),false),"OPERATOR","QC");
    }

    @GetMapping("/reports/{reportId}/download")
    public org.springframework.http.ResponseEntity<byte[]> download(@PathVariable String reportId) {
        var bytes=reportService.download(c.user().tenantId(),reportId);
        return org.springframework.http.ResponseEntity.ok().header("Content-Disposition","attachment; filename=ColdOfDuty-"+reportId+".pdf")
            .contentType(org.springframework.http.MediaType.APPLICATION_PDF).body(bytes);
    }
}
