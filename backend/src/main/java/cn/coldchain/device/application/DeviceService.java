package cn.coldchain.device.application;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import cn.coldchain.product.application.ProductService;
import static cn.coldchain.auth.AuthService.PASSWORD;

@Service
public class DeviceService {
    private final Db db;
    private final ProductService productService;
    private final org.springframework.data.redis.core.StringRedisTemplate redis;

    public DeviceService(Db db, ProductService productService, org.springframework.data.redis.core.StringRedisTemplate redis) {
        this.db = db;
        this.productService = productService;
        this.redis = redis;
    }

    private static final String COLUMNS="deviceId,tenantId,productId,kind,gatewayId,validUntil";
    public Row get(String t,String id) { return db.one("select "+COLUMNS+" from iot_device where tenantId=? and deviceId=?",t,id); }
    public List<Row> list(String t) {
        var rows=db.list("select "+COLUMNS+" from iot_device where tenantId=? order by deviceId",t);
        for(var row:rows) row.put("shadow",shadow(t,row.s("deviceId")));
        return rows;
    }
    public Object shadow(String t,String id) {
        var device=get(t,id);
        String raw=redis.opsForValue().get("cod:shadow:"+device.s("deviceId"));
        if(raw==null) return Map.of("online",false);
        var n=(com.fasterxml.jackson.databind.node.ObjectNode)parse(raw);
        n.put("online",System.currentTimeMillis()-ms(field(n,"sampledAt"))<15000);
        return n;
    }
    public Row create(String t,JsonNode n) {
        String product=field(n,"productId"), device=field(n,"deviceId"), kind=field(n,"kind"), secret=field(n,"secret");
        valid(productService.get(t,product).i("enabled")==1,"请先赋能产品");
        valid(device.matches("[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}") && secret.length()>=8 && secret.getBytes(java.nio.charset.StandardCharsets.UTF_8).length<=72,"请检查设备编号或密钥长度");
        valid(Set.of("DIRECT","GATEWAY","CHILD").contains(kind),"设备类型无效");
        String gateway=null;
        if(kind.equals("CHILD")) {
            var parent=get(t,field(n,"gatewayId"));
            valid(parent.s("kind").equals("GATEWAY"),"上级必须是网关");
            gateway=parent.s("deviceId");
        }
        db.run("insert into iot_device values(?,?,?,?,?,?,?)",device,t,product,kind,gateway,PASSWORD.encode(secret),
            n.hasNonNull("validUntil")?iso(ms(field(n,"validUntil"))):"2099-01-01T00:00:00.000Z");
        return get(t,device);
    }
    public Row authenticate(String device,String secret) {
        var rows=db.list("select * from iot_device where deviceId=?",device);
        check(!rows.isEmpty() && device.equals(rows.getFirst().s("deviceId")) && !"CHILD".equals(rows.getFirst().s("kind"))
            && secret!=null && PASSWORD.matches(secret,rows.getFirst().s("secretHash")),401,"DEVICE_AUTH","设备未授权");
        return rows.getFirst();
    }
    public Row probe(String id,String child) {
        var d=db.one("select "+COLUMNS+" from iot_device where deviceId=?",id);
        if(d.s("kind").equals("DIRECT") && child.isEmpty()) return d;
        check(d.s("kind").equals("GATEWAY") && !child.isEmpty(),403,"TOPOLOGY","非法代理上报");
        var sub=get(d.s("tenantId"),child);
        check(id.equals(sub.s("gatewayId")) && child.equals(sub.s("deviceId")),403,"TOPOLOGY","子设备不属于本网关");
        return sub;
    }
}
