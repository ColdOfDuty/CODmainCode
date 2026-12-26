package cn.coldchain.asset.api;

import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;
import cn.coldchain.asset.application.AssetService;

@RestController
@RequestMapping("/api/v1")
public class AssetController {
    private final Commands c;
    private final AssetService assetService;

    public AssetController(Commands c, AssetService assetService) {
        this.c = c;
        this.assetService = assetService;
    }


    @io.swagger.v3.oas.annotations.Operation(summary="资产及绑定列表")
    @GetMapping("/coldchain/assets")
    public Reply list() {
        String t=c.user().tenantId();
        return c.ok(assetService.list(t));
    }

    @io.swagger.v3.oas.annotations.Operation(summary="登记资产")
    @PostMapping("/coldchain/assets")
    public Reply create(@RequestBody JsonNode n) {
        String t=c.user().tenantId();
        return c.write(n,()->assetService.create(t,n),"OPERATOR");
    }

    @io.swagger.v3.oas.annotations.Operation(summary="绑定探头")
    @PostMapping("/coldchain/assets/bindings")
    public Reply bind(@RequestBody JsonNode n) {
        String t=c.user().tenantId();
        return c.write(n,()->assetService.bind(t,n),"OPERATOR");
    }
}
