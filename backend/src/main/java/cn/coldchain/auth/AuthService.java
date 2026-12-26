package cn.coldchain.auth;

import java.time.*;
import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;

@Service
public class AuthService {
    private final Db db;
    private final org.springframework.data.redis.core.StringRedisTemplate redis;

    public AuthService(Db db, org.springframework.data.redis.core.StringRedisTemplate redis) {
        this.db = db;
        this.redis = redis;
    }

    public static final org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder PASSWORD =
        new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder();
    public Actor authenticate(String token) {
        String value=token==null?null:redis.opsForValue().get("cod:session:"+token);
        check(value!=null,401,"UNAUTHORIZED","请重新登录");
        JsonNode n=parse(value);
        return new Actor(field(n,"tenantId"),field(n,"username"),field(n,"role"));
    }
    public Object login(JsonNode body) {
        String tenant=field(body,"tenantId"), name=field(body,"username");
        var rows=db.list("select * from sys_user join sys_user_role using(tenantId,username) where tenantId=? and username=?",tenant,name);
        check(!rows.isEmpty() && PASSWORD.matches(field(body,"password"),rows.getFirst().s("passwordHash")),401,"LOGIN_FAILED","租户、账号或密码错误");
        var row=rows.getFirst();
        var actor=new Actor(row.s("tenantId"),row.s("username"),row.s("roleName"));
        String token=id()+id();
        redis.opsForValue().set("cod:session:"+token,json(actor),Duration.ofHours(8));
        return Map.of("token",token,"user",actor);
    }
    public void logout(String token) { redis.delete("cod:session:"+token); }
}
