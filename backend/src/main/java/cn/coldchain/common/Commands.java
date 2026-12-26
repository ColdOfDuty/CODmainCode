package cn.coldchain.common;

import java.util.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Commands {
    private final Db db;
    private final jakarta.servlet.http.HttpServletRequest request;

    public Commands(Db db, jakarta.servlet.http.HttpServletRequest request) {
        this.db = db;
        this.request = request;
    }

    public Actor user() { return (Actor) request.getAttribute("user"); }
    public String requestId() { return (String)request.getAttribute("requestId"); }
    public Reply ok(Object data) { return new Reply(200,"success",requestId(),data); }

    @Transactional
    public Reply write(JsonNode body,java.util.function.Supplier<Object> work,String... roles) {
        Actor a=user();
        a.require(roles);
        String key=request.getHeader("Idempotency-Key");
        valid(key!=null && key.matches("[a-zA-Z0-9_.:-]{1,100}"),"缺少或无效的 Idempotency-Key");
        String fingerprint=digest(List.of(request.getRequestURI(),body));
        db.run("insert into sys_request(tenantId,actor,requestKey,fingerprint) values(?,?,?,?) on duplicate key update requestKey=requestKey",
            a.tenantId(),a.username(),key,fingerprint);
        var r=db.one("select * from sys_request where tenantId=? and actor=? and requestKey=? for update",a.tenantId(),a.username(),key);
        check(fingerprint.equals(r.s("fingerprint")),409,"KEY_CONFLICT","相同幂等键对应不同请求");
        if(r.get("result")!=null) return ok(parse(r.s("result")));
        Object data=work.get();
        db.run("update sys_request set result=? where tenantId=? and actor=? and requestKey=?",json(data),a.tenantId(),a.username(),key);
        return ok(data);
    }
}
