package cn.coldchain.asset.application;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import cn.coldchain.device.application.DeviceService;

@Service
public class AssetService {
    private final Db db;
    private final DeviceService deviceService;

    public AssetService(Db db, DeviceService deviceService) {
        this.db = db;
        this.deviceService = deviceService;
    }

    public List<Row> list(String t) {
        var rows=db.list("select * from cc_asset where tenantId=?",t);
        for(Row r:rows) r.put("bindings",db.list("select * from cc_asset_device where assetId=?",r.s("assetId")));
        return rows;
    }
    public Row asset(String t,String id) {
        return db.one("select * from cc_asset where tenantId=? and assetId=? for update",t,id);
    }
    public Row create(String t,JsonNode n) {
        String id=id(),kind=field(n,"kind");
        valid(Set.of("WAREHOUSE","TRUCK","CABINET","QUARANTINE").contains(kind),"资产类型错误");
        db.run("insert into cc_asset values(?,?,?,?)",id,t,field(n,"name"),kind);
        return asset(t,id);
    }
    public Row bind(String t,JsonNode n) {
        String asset=asset(t,field(n,"assetId")).s("assetId");
        var device=deviceService.get(t,field(n,"deviceId"));
        valid(!"GATEWAY".equals(device.s("kind")),"请选择探头");
        String at=n.hasNonNull("startTime")?iso(ms(field(n,"startTime"))):now();
        valid(ms(at)<=System.currentTimeMillis(),"暂不支持预约绑定");
        db.run("insert into cc_asset_device values(?,?,?,null,1)",asset,device.s("deviceId"),at);
        return db.one("select * from cc_asset_device where deviceId=? and live=1",device.s("deviceId"));
    }
    public List<Row> probes(String t,String id,String kind,String at) {
        valid(asset(t,id).s("kind").equals(kind),"资产类型与交接环节不符");
        var rows=db.list("select deviceId from cc_asset_device where assetId=? and startTime<=? and (endTime is null or endTime>?)",id,at,at);
        check(!rows.isEmpty(),409,"NO_PROBE","资产尚未绑定探头");
        return rows;
    }
}
