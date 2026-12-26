package cn.coldchain.alert.domain;

import java.util.List;
import java.util.TreeMap;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;

class CoverageTest {
    private static final long MINUTE = 60_000;

    @Test void ccTc04UsesExactlyTheSpecifiedHalfOpenIntervals() {
        var a = new TreeMap<Long, ThermalRule.Interval>();
        var b = new TreeMap<Long, ThermalRule.Interval>();
        a.put(0L, new ThermalRule.Interval(10 * MINUTE, 4));
        a.put(20 * MINUTE, new ThermalRule.Interval(38 * MINUTE, 4));
        a.put(38 * MINUTE, new ThermalRule.Interval(50 * MINUTE, 10));
        a.put(50 * MINUTE, new ThermalRule.Interval(60 * MINUTE, 4));
        b.put(0L, new ThermalRule.Interval(30 * MINUTE, 5));
        b.put(30 * MINUTE, new ThermalRule.Interval(42 * MINUTE, 11));
        b.put(42 * MINUTE, new ThermalRule.Interval(60 * MINUTE, 5));
        var limits = new ThermalRule.Limits(2, 8, 5 * MINUTE, 10 * MINUTE, 5 * MINUTE);
        var stats = ThermalRule.aggregate(0, 60 * MINUTE, List.of(a, b), limits, 4.0, 11.0);
        assertEquals(50 * MINUTE, stats.validMs());
        assertEquals(10 * MINUTE, stats.missingMs());
        assertEquals(83.33, stats.coveragePct());
        assertEquals(20 * MINUTE, stats.overMs());
    }
}
