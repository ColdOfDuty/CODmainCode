package cn.coldchain.common;

import java.util.*;

public class Row extends LinkedHashMap<String,Object> {
    public String s(String key) { return (String)get(key); }
    public int i(String key) { return ((Number)get(key)).intValue(); }
    public double d(String key) { return ((Number)get(key)).doubleValue(); }
}
