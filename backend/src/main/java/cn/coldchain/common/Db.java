package cn.coldchain.common;

import java.util.*;
import static cn.coldchain.common.Api.*;
import org.springframework.stereotype.Service;

@Service
public class Db {
    private final org.springframework.jdbc.core.JdbcTemplate jdbc;

    public Db(org.springframework.jdbc.core.JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public int run(String sql,Object... args) { return jdbc.update(sql,args); }
    public List<Row> list(String sql,Object... args) {
        return jdbc.query(sql,(rs,index)->{
            Row row=new Row();
            for(int i=1;i<=rs.getMetaData().getColumnCount();i++) {
                String k=rs.getMetaData().getColumnLabel(i);
                Object value=rs.getObject(i);
                if (value instanceof Long && k.equals("id")) value=value.toString();
                row.put(k,value);
            }
            return row;
        },args);
    }
    public Row one(String sql,Object... args) {
        var rows=list(sql,args);
        check(!rows.isEmpty(),404,"NOT_FOUND","记录不存在或不属于当前租户");
        return rows.getFirst();
    }
    public boolean exists(String sql,Object... args) { return !list(sql,args).isEmpty(); }
}
