package cn.coldchain.system;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import cn.coldchain.auth.AuthService;
import org.springframework.web.servlet.HandlerInterceptor;
import jakarta.servlet.http.*;
import org.springframework.web.servlet.config.annotation.*;

@org.springframework.context.annotation.Configuration
public class Access implements WebMvcConfigurer, HandlerInterceptor {
    private final AuthService authService;
    private final Db db;

    public Access(AuthService authService, Db db) {
        this.authService = authService;
        this.db = db;
    }

    @Override public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns("/api/v1/**");
    }
    @Override public boolean preHandle(HttpServletRequest req,HttpServletResponse res,Object handler) {
        req.setAttribute("requestId",id());
        String route=req.getRequestURI();
        if(Set.of("/api/v1/auth/login","/api/v1/iot/telemetry","/api/v1/iot/connect").contains(route)) return true;
        String header=req.getHeader("Authorization");
        String token=header!=null && header.startsWith("Bearer ")?header.substring(7):null;
        req.setAttribute("user",authService.authenticate(token));
        req.setAttribute("token",token);
        return true;
    }
    @Override public void afterCompletion(HttpServletRequest req,HttpServletResponse res,Object handler,Exception ex) {
        if("GET".equals(req.getMethod()) && !req.getRequestURI().endsWith("/download") || req.getRequestURI().endsWith("/telemetry")) return;
        Actor a=(Actor)req.getAttribute("user");
        JsonNode login=(JsonNode)req.getAttribute("login");
        String tenant=login==null?"-":login.path("tenantId").asText("-");
        db.run("insert into sys_audit(tenantId,actor,requestId,operation,status,createdAt) values(?,?,?,?,?,?)",
            a!=null?a.tenantId():tenant.substring(0,Math.min(32,tenant.length())),
            a!=null?a.username():"anonymous",req.getAttribute("requestId"),req.getMethod()+" "+req.getRequestURI(),res.getStatus(),now());
    }
}
