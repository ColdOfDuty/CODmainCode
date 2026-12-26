package cn.coldchain.alert.domain;

import java.util.*;

public final class ThermalRule {
    public record Sample(long at,double temperature,boolean valid) {}
    public record Limits(double min,double max,long gap,long duration,long recovery) {
        public boolean high(double v) { return v<min || v>max; }
    }
    public record Stats(long totalMs,long validMs,long missingMs,long overMs,double coveragePct,
                        Double minTemp,Double maxTemp,Long triggered,Long recovered) {}
    record Interval(long end,double temperature) {}

    // Sweep the union of sample boundaries. Only pairs of adjacent valid readings
    // certify the intervening time. A gap interrupts both continuous timers.
    public static Stats evaluate(long start,long end,List<List<Sample>> probes,Limits limits) {
        List<TreeMap<Long,Interval>> tracks=new ArrayList<>();
        Double min=null,max=null;
        for(var samples:probes) {
            TreeMap<Long,Interval> track=new TreeMap<>();
            tracks.add(track);
            Sample previous=null;
            for(Sample s:samples) {
                if(s.at<start || s.at>=end) continue;
                if(s.valid) {
                    min=min==null?s.temperature:Math.min(min,s.temperature);
                    max=max==null?s.temperature:Math.max(max,s.temperature);
                }
                if(previous!=null && s.valid && previous.valid && s.at-previous.at<=limits.gap && s.at>previous.at) {
                    track.put(previous.at,new Interval(s.at,previous.temperature));
                }
                previous=s;
            }
        }
        return aggregate(start,end,tracks,limits,min,max);
    }

    static Stats aggregate(long start,long end,List<TreeMap<Long,Interval>> tracks,Limits limits,
                           Double min,Double max) {
        TreeSet<Long> times=new TreeSet<>(List.of(start,end));
        for (var track:tracks) {
            track.forEach((left,interval)->{
                times.add(left);
                times.add(interval.end);
            });
        }
        long valid=0,over=0,badRun=0,goodRun=0,left=start;
        Long trigger=null,recovery=null;
        for(long right:times.tailSet(start,false)) {
            boolean covered=!tracks.isEmpty(),bad=false;
            for(var track:tracks) {
                var entry=track.floorEntry(left);
                if(entry==null || entry.getValue().end<right) { covered=false; break; }
                bad |= limits.high(entry.getValue().temperature);
            }
            long step=right-left;
            if(covered) valid+=step;
            if(covered && bad) over+=step;
            badRun=covered && bad?badRun+step:0;
            goodRun=covered && !bad?goodRun+step:0;
            if(badRun>=limits.duration && (trigger==null || recovery!=null)) {
                trigger=right-badRun+limits.duration; recovery=null;
            }
            if(trigger!=null && recovery==null && goodRun>=limits.recovery) recovery=right-goodRun+limits.recovery;
            left=right;
        }
        long total=end-start;
        return new Stats(total,valid,total-valid,over,total<=0?0:Math.round(valid*10000.0/total)/100.0,min,max,trigger,recovery);
    }
}
