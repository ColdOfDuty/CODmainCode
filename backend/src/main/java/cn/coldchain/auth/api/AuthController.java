package cn.coldchain.auth.api;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;
import cn.coldchain.auth.AuthService;

@RestController
@RequestMapping("/api/v1")
public class AuthController {
    private final AuthService authService;
    private final Commands c;
    private final jakarta.servlet.http.HttpServletRequest request;

    public AuthController(AuthService authService, Commands c, jakarta.servlet.http.HttpServletRequest request) {
        this.authService = authService;
        this.c = c;
        this.request = request;
    }

    @PostMapping("/auth/login")
    public Reply login(@RequestBody JsonNode body) {
        request.setAttribute("login",body);
        var result=authService.login(body);
        request.setAttribute("user",((Map<?,?>)result).get("user"));
        return c.ok(result);
    }
    @GetMapping("/auth/me") public Reply me() { return c.ok(c.user()); }
    @DeleteMapping("/auth/logout") public Reply logout() {
        authService.logout((String)request.getAttribute("token"));
        return c.ok(Map.of("loggedOut",true));
    }
}
