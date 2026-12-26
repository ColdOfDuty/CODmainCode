package cn.coldchain.common;

import java.time.*;
import java.util.*;
import static cn.coldchain.common.Api.*;
import org.springframework.web.bind.annotation.*;

@RestControllerAdvice
public class Errors {
    @ExceptionHandler(Exception.class)
    public org.springframework.http.ResponseEntity<Reply> failure(Exception e,jakarta.servlet.http.HttpServletRequest req) {
        Fault f=switch(e) {
            case Fault x -> x;
            case org.springframework.dao.DuplicateKeyException x -> new Fault(409,"CONFLICT","编号已存在或操作重复");
            case org.springframework.web.ErrorResponse x -> new Fault(x.getStatusCode().value(),"REQUEST_ERROR","请求格式或路径有误");
            case IllegalArgumentException x -> new Fault(400,"INVALID_INPUT","参数错误");
            case DateTimeException x -> new Fault(400,"INVALID_TIME","请提供带时区的 ISO 时间");
            case org.springframework.http.converter.HttpMessageNotReadableException x -> new Fault(400,"INVALID_JSON","请检查 JSON");
            default -> {
                org.slf4j.LoggerFactory.getLogger(getClass()).error("Request failed {}",req.getAttribute("requestId"),e);
                yield new Fault(503,"UNAVAILABLE","依赖服务暂不可用");
            }
        };
        return org.springframework.http.ResponseEntity.status(f.status).body(new Reply(f.status,f.getMessage(),
            Objects.toString(req.getAttribute("requestId"),id()),Map.of("errorCode",f.code)));
    }
}
