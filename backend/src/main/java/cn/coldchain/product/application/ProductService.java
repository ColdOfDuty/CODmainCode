package cn.coldchain.product.application;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import cn.coldchain.telemetry.infrastructure.TimeSeries;

@Service
public class ProductService {
    private final Db db;
    private final TimeSeries timeSeries;

    public ProductService(Db db, TimeSeries timeSeries) {
        this.db = db;
        this.timeSeries = timeSeries;
    }

    public List<Row> list(String t) { return db.list("select * from iot_product where tenantId=?",t); }
    public Row get(String t,String id) { return db.one("select * from iot_product where tenantId=? and productId=?",t,id); }
    public Row create(String t,JsonNode n) {
        double min=number(n,"minTemp"),max=number(n,"maxTemp");
        valid(min>=-100 && max<=150 && min<max,"量程必须在 -100 至 150 ℃ 之间且下限小于上限");
        String id=id();
        db.run("insert into iot_product values(?,?,?,?,?,1,0)",id,t,field(n,"name"),min,max);
        db.run("insert into iot_model_version values(?,1,?)",id,json(Map.of("temperature","double °C","humidity","double %","doorStatus","OPEN/CLOSED","batteryPct","int %")));
        return get(t,id);
    }
    public Row enable(String t,String id) {
        var product=get(t,id);
        product.put("tableName",timeSeries.empower(product.s("productId")));
        db.run("update iot_product set enabled=1 where productId=?",id);
        product.put("enabled",1);
        return product;
    }
}
