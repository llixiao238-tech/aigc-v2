package com.aigc.platform.survey;

import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * 盲评问卷控制器
 * POST /api/survey/submit  — 提交整份问卷（11 题）
 * GET  /api/survey/responses — 查询所有答卷（按批次聚合）
 */
@RestController
@RequestMapping("/api/survey")
@RequiredArgsConstructor
public class SurveyController {

    private final SurveyResponseRepository repository;

    /**
     * 提交问卷
     * body: { "answers": [ { "questionNo": 1, "shotId": 4, "shotTitle": "...",
     *                        "videoARef": "...", "videoBRef": "...", "choice": "A"|"B"|"TIE",
     *                        "elapsedSeconds": 12 }, ... ] }
     */
    @PostMapping("/submit")
    public ResponseEntity<Map<String, Object>> submit(@RequestBody SubmitRequest request) {
        if (request.getAnswers() == null || request.getAnswers().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "answers is empty"));
        }
        String batchNo = UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        List<SurveyResponse> saved = new ArrayList<>();
        for (AnswerDto a : request.getAnswers()) {
            if (a.getQuestionNo() == null || a.getChoice() == null) {
                continue;
            }
            String choice = a.getChoice().trim().toUpperCase();
            if (!choice.equals("A") && !choice.equals("B") && !choice.equals("TIE")) {
                continue;
            }
            SurveyResponse r = SurveyResponse.builder()
                    .batchNo(batchNo)
                    .questionNo(a.getQuestionNo())
                    .shotId(a.getShotId())
                    .shotTitle(a.getShotTitle())
                    .videoARef(a.getVideoARef())
                    .videoBRef(a.getVideoBRef())
                    .choice(choice)
                    .elapsedSeconds(a.getElapsedSeconds())
                    .build();
            saved.add(repository.save(r));
        }
        return ResponseEntity.ok(Map.of(
                "success", true,
                "batchNo", batchNo,
                "savedCount", saved.size()));
    }

    /**
     * 查询答卷；可选 batchNo 参数，仅返回指定批次
     */
    @GetMapping("/responses")
    public ResponseEntity<Map<String, Object>> responses(@RequestParam(name = "batchNo", required = false) String batchNo) {
        List<SurveyResponse> all;
        if (batchNo != null && !batchNo.isBlank()) {
            all = repository.findByBatchNoOrderByIdAsc(batchNo.trim().toUpperCase());
        } else {
            all = repository.findAll();
        }
        Map<String, Object> resp = new HashMap<>();
        resp.put("total", all.size());
        resp.put("batchNo", batchNo);
        resp.put("responses", all);
        return ResponseEntity.ok(resp);
    }

    // --- DTO ---

    public static class SubmitRequest {
        private List<AnswerDto> answers;
        public List<AnswerDto> getAnswers() { return answers; }
        public void setAnswers(List<AnswerDto> answers) { this.answers = answers; }
    }

    public static class AnswerDto {
        private Integer questionNo;
        private Long shotId;
        private String shotTitle;
        private String videoARef;
        private String videoBRef;
        private String choice;
        private Integer elapsedSeconds;
        public Integer getQuestionNo() { return questionNo; }
        public void setQuestionNo(Integer questionNo) { this.questionNo = questionNo; }
        public Long getShotId() { return shotId; }
        public void setShotId(Long shotId) { this.shotId = shotId; }
        public String getShotTitle() { return shotTitle; }
        public void setShotTitle(String shotTitle) { this.shotTitle = shotTitle; }
        public String getVideoARef() { return videoARef; }
        public void setVideoARef(String videoARef) { this.videoARef = videoARef; }
        public String getVideoBRef() { return videoBRef; }
        public void setVideoBRef(String videoBRef) { this.videoBRef = videoBRef; }
        public String getChoice() { return choice; }
        public void setChoice(String choice) { this.choice = choice; }
        public Integer getElapsedSeconds() { return elapsedSeconds; }
        public void setElapsedSeconds(Integer elapsedSeconds) { this.elapsedSeconds = elapsedSeconds; }
    }
}
