package com.aigc.platform.survey;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * 问卷答题记录仓储
 */
public interface SurveyResponseRepository extends JpaRepository<SurveyResponse, Long> {

    /** 按批次查询 */
    List<SurveyResponse> findByBatchNoOrderByIdAsc(String batchNo);

    /** 按题号统计查询 */
    List<SurveyResponse> findByQuestionNoOrderByIdAsc(Integer questionNo);
}
