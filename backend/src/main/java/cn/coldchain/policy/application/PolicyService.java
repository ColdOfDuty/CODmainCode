package cn.coldchain.policy.application;

import java.util.*;
import cn.coldchain.common.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;

@Service
public class PolicyService {
    private final Db db;

    public PolicyService(Db db) {
        this.db = db;
    }

    public List<Row> list(String t) { return db.list("select * from cc_policy_version where tenantId=?",t); }
    public Row get(String t,String id) { return db.one("select * from cc_policy_version where tenantId=? and policyId=?",t,id); }
    public Row publish(String t,JsonNode n) {
        double min=number(n,"minTemp"),max=number(n,"maxTemp"),pct=number(n,"coveragePct");
        valid(min<max && pct>0 && pct<=100,"温控区间或最低覆盖率错误");
        String id=id();
        db.run("insert into cc_policy_version values(?,?,?,?,?,?,?,?,?,1)",id,t,field(n,"name"),min,max,
            count(n,"durationSec"),count(n,"recoverSec"),count(n,"maxGapSec"),pct);
        return get(t,id);
    }
}
