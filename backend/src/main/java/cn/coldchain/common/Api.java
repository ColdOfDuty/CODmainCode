package cn.coldchain.common;

import java.time.*;
import java.util.*;
import com.fasterxml.jackson.databind.JsonNode;

public final class Api {
    private static final com.fasterxml.jackson.databind.ObjectMapper JSON =
        new com.fasterxml.jackson.databind.ObjectMapper().enable(com.fasterxml.jackson.databind.SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS);
    private static final java.time.format.DateTimeFormatter UTC = new java.time.format.DateTimeFormatterBuilder().appendInstant(3).toFormatter();
    public static String id() { return UUID.randomUUID().toString(); }
    public static String now() { return iso(System.currentTimeMillis()); }
    public static String iso(long ms) { return UTC.format(Instant.ofEpochMilli(ms)); }
    public static long ms(String time) { return Instant.parse(time).toEpochMilli(); }
    public static String hash(byte[] bytes) {
        try { return HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch(Exception e) { throw new IllegalStateException(e); }
    }
    public static String digest(Object value) { return hash(json(value).getBytes(java.nio.charset.StandardCharsets.UTF_8)); }
    public static String json(Object value) {
        try { return JSON.writeValueAsString(value); } catch(Exception e) { throw new IllegalArgumentException(e); }
    }
    public static JsonNode parse(String value) {
        try { return JSON.readTree(value); } catch(Exception e) { throw new Fault(400,"INVALID_JSON","报文格式错误"); }
    }
    public static class Fault extends RuntimeException {
        public final int status;
        public final String code;
        public Fault(int status,String code,String message) { super(message); this.status=status; this.code=code; }
    }
    public static void check(boolean ok,int status,String code,String message) {
        if (!ok) throw new Fault(status,code,message);
    }
    public static void valid(boolean ok,String message) { check(ok,400,"INVALID_INPUT",message); }
    public static void state(boolean ok) { check(ok,409,"INVALID_STATE","当前状态不允许此操作"); }
    public static String field(JsonNode n,String key) {
        var f=n.path(key);
        valid(f.isTextual() && !f.asText().isBlank() && f.asText().length()<=80,"请填写 "+key);
        return f.asText();
    }
    public static double number(JsonNode n,String key) {
        valid(n.path(key).isNumber() && Double.isFinite(n.path(key).asDouble()),key+" 必须为数值");
        return n.get(key).asDouble();
    }
    public static int count(JsonNode n,String key) {
        valid(n.path(key).isInt() && n.path(key).intValue()>0,key+" 必须为正整数");
        return n.get(key).asInt();
    }
    public record Actor(String tenantId,String username,String role) {
        public void require(String... roles) {
            check(role.equals("ADMIN") || List.of(roles).contains(role),403,"FORBIDDEN","没有操作权限");
        }
    }
    public record Reply(int code,String msg,String requestId,Object data) {}
}
