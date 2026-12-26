package cn.coldchain.report.application;

import java.util.*;
import static cn.coldchain.common.Api.*;
import com.fasterxml.jackson.databind.JsonNode;

import org.apache.pdfbox.pdmodel.*;
import org.apache.pdfbox.pdmodel.font.*;

final class TracePdf {
    static byte[] render(JsonNode data,int revision,String at) {
        var b=data.get("batch");
        List<String> lines=new ArrayList<>();
        lines.add("ColdOfDuty    /    Cold chain trace    /    Rev. "+revision);
        lines.add("Issued UTC: "+at);
        lines.add("Trace: "+b.path("traceCode").asText());
        lines.add("Batch: "+b.path("batchId").asText()+"    Units: "+b.path("quantity").asInt()+"    "+b.path("status").asText());
        lines.add("Temperature limits: "+data.at("/policy/minTemp")+" to "+data.at("/policy/maxTemp")+" C");
        lines.add("STAGES    /    coverage, temperature range, excursion and missing time");
        for(var s:data.get("stages")) {
            var r=s.get("stats");
            lines.add(s.path("kind").asText()+"    "+s.path("startTime").asText()+" - "+s.path("endTime").asText("open"));
            lines.add("Coverage "+r.get("coveragePct")+"%    Min / max "+r.get("minTemp")+" / "+r.get("maxTemp")+
                " C    Excursion "+r.get("overMs")+" ms    Missing "+r.get("missingMs")+" ms");
        }
        lines.add("HANDOFFS");
        for(var h:data.get("timeline")) lines.add(h.path("createdAt").asText()+"    "+h.path("action").asText()+"    "+h.at("/details/risks").toString());
        lines.add("ALERTS: "+data.path("alerts").size());
        for(var a:data.get("alerts")) lines.add(a.get("triggeredAt")+"    "+a.get("ruleName")+"    "+a.get("status"));
        try(var doc=new PDDocument();var bytes=new java.io.ByteArrayOutputStream()) {
            for(int i=0;i<lines.size();i+=34) {
                var page=new PDPage();
                doc.addPage(page);
                try(var stream=new PDPageContentStream(doc,page)) {
                    stream.beginText(); stream.newLineAtOffset(40,740);
                    var font=new PDType1Font(Standard14Fonts.FontName.HELVETICA);
                    for(int k=i;k<Math.min(lines.size(),i+34);k++) {
                        String line=lines.get(k);
                        stream.setFont(font,Math.min(k==0?18:11,520000f/Math.max(1,font.getStringWidth(line))));
                        stream.showText(line); stream.newLineAtOffset(0,-20);
                    }
                    stream.endText();
                }
            }
            doc.save(bytes); return bytes.toByteArray();
        } catch(java.io.IOException e) { throw new IllegalStateException(e); }
    }
}
