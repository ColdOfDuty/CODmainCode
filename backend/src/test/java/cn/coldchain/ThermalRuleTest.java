package cn.coldchain;

import cn.coldchain.alert.domain.ThermalRule;
import cn.coldchain.alert.domain.ThermalRule.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class ThermalRuleTest {
    static final long MIN=60000;
    static final Limits LIMITS=new Limits(2,8,5*MIN,10*MIN,5*MIN);

    @Test void twoProbesUseIntersectionAndUnion() {
        List<Sample> a=new ArrayList<>(),b=new ArrayList<>();
        for(int i=0;i<=60;i++) {
            if(i<=10 || i>=20) a.add(new Sample(i*MIN,i>=38 && i<50?10:4,true));
            b.add(new Sample(i*MIN,i>=30 && i<42?11:4,true));
        }
        // The last pair ends just inside the right-open stage boundary.
        a.set(50,new Sample(60*MIN-1,4,true));
        b.set(60,new Sample(60*MIN-1,4,true));
        var stats=ThermalRule.evaluate(0,60*MIN,List.of(a,b),LIMITS);
        assertEquals(83.33,stats.coveragePct());
        assertEquals(50*MIN-1,stats.validMs());
        assertEquals(20*MIN,stats.overMs());
        assertEquals(40*MIN,stats.triggered());
        assertEquals(55*MIN,stats.recovered());
    }
    @Test void fourMinuteSpikeCannotTrigger() {
        var curve=List.of(new Sample(0,9.5,true),new Sample(4*MIN,5,true),new Sample(8*MIN,5,true));
        var stats=ThermalRule.evaluate(0,9*MIN,List.of(curve),LIMITS);
        assertNull(stats.triggered());
        assertEquals(4*MIN,stats.overMs());
    }
    @Test void recoveryDoesNotEraseTrigger() {
        List<Sample> samples=new ArrayList<>();
        for(int i=0;i<=23;i++) samples.add(new Sample(i*MIN,i<18?10.2:4.5,true));
        var stats=ThermalRule.evaluate(0,24*MIN,List.of(samples),LIMITS);
        assertEquals(10*MIN,stats.triggered());
        assertEquals(23*MIN,stats.recovered());
        assertEquals(18*MIN,stats.overMs());
    }
    @Test void invalidAndBoundarySamplesCannotBridgeGap() {
        var s=List.of(new Sample(-1,2,true),new Sample(0,11,true),new Sample(3*MIN,9,false),
            new Sample(5*MIN,11,true),new Sample(10*MIN,15,true));
        var stats=ThermalRule.evaluate(0,10*MIN,List.of(s),LIMITS);
        assertEquals(10*MIN,stats.missingMs());
        assertEquals(11,stats.maxTemp());
        assertNull(stats.triggered());
    }
}
