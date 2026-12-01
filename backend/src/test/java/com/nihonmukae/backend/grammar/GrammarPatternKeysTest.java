package com.nihonmukae.backend.grammar;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

class GrammarPatternKeysTest {

    @Test
    void variantsAndOptionalPartsAllBecomeKeys() {
        assertEquals(List.of("ようが", "ようと", "ようとも"), GrammarService.patternKeys("～ようが/ようと(も)"));
        assertEquals(List.of("させられる", "させられるsaikhiếnbịđộng"), GrammarService.patternKeys("～させられる(sai khiến bị động)"));
        assertEquals(List.of("ざるを得ない"), GrammarService.patternKeys("〜 ざるを得ない"));
    }
}
