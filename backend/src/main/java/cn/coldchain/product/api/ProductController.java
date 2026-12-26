package cn.coldchain.product.api;

import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;
import cn.coldchain.product.application.ProductService;

@RestController
@RequestMapping("/api/v1")
public class ProductController {
    private final Commands c;
    private final ProductService productService;

    public ProductController(Commands c, ProductService productService) {
        this.c = c;
        this.productService = productService;
    }


    @io.swagger.v3.oas.annotations.Operation(summary="产品列表")
    @GetMapping("/iot/product")
    public Reply list() {
        String t=c.user().tenantId();
        return c.ok(productService.list(t));
    }

    @io.swagger.v3.oas.annotations.Operation(summary="新建温湿度产品")
    @PostMapping("/iot/product")
    public Reply create(@RequestBody JsonNode n) {
        String t=c.user().tenantId();
        return c.write(n,()->productService.create(t,n),"ADMIN");
    }

    @io.swagger.v3.oas.annotations.Operation(summary="赋能产品")
    @PostMapping("/iot/product/empower/{productId}")
    public Reply enable(@PathVariable String productId) {
        String t=c.user().tenantId();
        return c.write(parse("{}"),()->productService.enable(t,productId),"ADMIN");
    }
}
