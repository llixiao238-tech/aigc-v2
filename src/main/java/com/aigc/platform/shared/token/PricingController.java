package com.aigc.platform.shared.token;

import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 计价查询接口。
 *
 * <p>前端「预计消耗」不自己写公式，改读 {@code /api/pricing/video-rates} 的价目表做本地计算；
 * 需要权威单条报价时打 {@code /api/pricing/quote}。两处都走 {@link TokenPricing}，
 * 与后端实扣同源，避免再次出现「显示 120、实扣 200」的两套口径。
 */
@RestController
@RequestMapping("/api/pricing")
@RequiredArgsConstructor
public class PricingController {

    private final TokenPricing tokenPricing;

    /** 价目表：视频档位、图像档位（按模型）、最短/最长秒数、换算系数、参考图上限 */
    @GetMapping("/video-rates")
    public Map<String, Object> videoRates() {
        TokenPricing.RateCard card = tokenPricing.rateCard();
        List<Map<String, Object>> tiers = card.tiers().stream()
                .map(t -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("tier", t.tier());
                    m.put("pointsPerSecond", t.pointsPerSecond());
                    m.put("tokensPerSecond", t.tokensPerSecond());
                    return m;
                })
                .collect(Collectors.toList());

        List<Map<String, Object>> imageRates = card.imageRates().stream()
                .map(r -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("model", r.model());
                    m.put("tier", r.tier());
                    m.put("providerPoints", r.providerPoints());
                    m.put("tokens", r.tokens());
                    m.put("perReferencePoints", r.perReferencePoints());
                    m.put("perReferenceTokens", r.perReferenceTokens());
                    return m;
                })
                .collect(Collectors.toList());

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("tiers", tiers);
        body.put("minSeconds", card.minSeconds());
        body.put("maxSeconds", card.maxSeconds());
        body.put("defaultSeconds", card.defaultSeconds());
        body.put("tokensPerProviderPoint", card.tokensPerProviderPoint());
        body.put("tokensPerRmb", card.tokensPerRmb());
        body.put("imageTokens", card.imageTokens());
        body.put("imageRates", imageRates);
        body.put("imageMaxReferences", card.imageMaxReferences());
        body.put("modelVideoRates", card.modelVideoRates());
        body.put("modelTextRates", card.modelTextRates());
        body.put("threedTokens", card.threedTokens());
        // 剧本生成按次计价（SCRIPTIZE 属长文本重档），前端发送按钮展示预估消耗
        body.put("scriptTokens", tokenPricing.quoteText("", "SCRIPTIZE").tokens());
        return body;
    }

    /** 单条报价：视频按秒，图像按「模型 + 档位 + 参考图张数」 */
    @GetMapping("/quote")
    public Map<String, Object> quote(@RequestParam(required = false) String mediaType,
                                    @RequestParam(required = false) String model,
                                    @RequestParam(required = false) String resolution,
                                    @RequestParam(required = false) Integer duration,
                                    @RequestParam(required = false) Integer count,
                                    @RequestParam(required = false) Integer references) {
        boolean image = mediaType != null && "image".equalsIgnoreCase(mediaType.trim());
        TokenPricing.Quote q = image
                ? tokenPricing.quoteImage(model, resolution, references == null ? 0 : references)
                : tokenPricing.quoteVideo(model, resolution, duration, count);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mediaType", q.mediaType());
        body.put("tokens", q.tokens());
        body.put("costRmb", tokenPricing.tokensToRmb(q.tokens()));
        body.put("tokensPerRmb", tokenPricing.getTokensPerRmb());
        body.put("providerPoints", q.providerPoints());
        body.put("tier", q.tier());
        body.put("seconds", q.seconds());
        body.put("count", q.count());
        body.put("pointsPerSecond", q.pointsPerSecond());
        body.put("tokensPerProviderPoint", q.tokensPerProviderPoint());
        body.put("fallback", q.fallback());
        return body;
    }
}
