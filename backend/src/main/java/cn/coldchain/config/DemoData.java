package cn.coldchain.config;

import java.util.*;
import cn.coldchain.common.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import cn.coldchain.telemetry.infrastructure.TimeSeries;
import static cn.coldchain.auth.AuthService.PASSWORD;

@Service
@org.springframework.context.annotation.Profile("local")
@org.springframework.scheduling.annotation.EnableScheduling
public class DemoData {
    private final Db db;
    private final TimeSeries timeSeries;

    public DemoData(Db db, TimeSeries timeSeries) {
        this.db = db;
        this.timeSeries = timeSeries;
    }

    @org.springframework.context.event.EventListener(org.springframework.boot.context.event.ApplicationReadyEvent.class)
    @Transactional
    public void init() {
        timeSeries.empower("p1");
        for(String t:List.of("demo","other")) for(String role:List.of("ADMIN","OPERATOR","VIEWER","QC")) {
            String user=role.toLowerCase(Locale.ROOT);
            if(!db.exists("select 1 from sys_user where tenantId=? and username=?",t,user)) {
                db.run("insert into sys_user values(?,?,?)",t,user,PASSWORD.encode("ColdDemo24!"));
                db.run("insert into sys_user_role values(?,?,?)",t,user,role);
            }
        }
        for(String asset:List.of("warehouse","truck","store","hold")) {
            String d=asset+"-01";
            if(!db.exists("select 1 from iot_device where deviceId=?",d)) {
                db.run("insert into iot_device values(?,'demo','p1','DIRECT',null,?,'2099-01-01T00:00:00.000Z')",d,PASSWORD.encode("probe-demo"));
                db.run("insert into cc_asset_device values(?,?,'2020-01-01T00:00:00.000Z',null,1)",asset,d);
            }
        }
    }
}
