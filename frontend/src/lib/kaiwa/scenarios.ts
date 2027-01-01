/**
 * Kịch bản có sẵn của Kaiwa. Sửa hoặc thêm trực tiếp ở file này, không cần DB.
 * `register` là mức lịch sự người học cần dùng, không phải của AI: sếp nói với nhân viên thì không dùng kính ngữ.
 */
export type ScenarioGroup = "business" | "zatsudan" | "onboarding" | "custom";
export type Register = "casual" | "teinei" | "keigo";

export interface Goal {
  id: string;
  textVi: string;
}

export interface Scenario {
  id: string;
  group: ScenarioGroup;
  titleVi: string;
  setting: string;
  aiRole: string;
  userRole: string;
  register: Register;
  /** 1 đến 3 nhiệm vụ */
  goals: Goal[];
  keyPhrases: { ja: string; vi: string }[];
  /** Trình độ gợi ý, không khoá trình độ khác */
  levels: number[];
  /** Cách AI mở lời, khi câu mở đầu không hiển nhiên (ví dụ người học là người nghe máy) */
  opening?: string;
}

export const MAX_GOALS = 3;

export const REGISTER_LABEL: Record<Register, string> = {
  casual: "Thân mật",
  teinei: "Lịch sự",
  keigo: "Kính ngữ",
};

export const GROUP_LABEL: Record<ScenarioGroup, string> = {
  business: "Công sở",
  zatsudan: "Nói chuyện phiếm",
  onboarding: "Nhập công ty",
  custom: "Của tôi",
};

/** Mã nhiệm vụ đi theo thứ tự: g1, g2, g3 */
export const toGoals = (texts: string[]): Goal[] => texts.map((textVi, i) => ({ id: `g${i + 1}`, textVi }));

export const SCENARIOS: Scenario[] = [
  // ─── Công sở ───
  {
    id: "morning-greeting",
    group: "business",
    titleVi: "Chào buổi sáng",
    setting: "Buổi sáng ở văn phòng, trước giờ làm. Hai người gặp nhau cạnh máy pha cà phê và nói vài câu trước khi vào việc.",
    aiRole: "Trưởng phòng Tanaka (田中部長), thân thiện, hay hỏi thăm nhân viên",
    userRole: "Nhân viên mới trong phòng",
    register: "teinei",
    goals: toGoals(["Chào buổi sáng", "Nói một câu xã giao", "Trả lời câu hỏi của trưởng phòng"]),
    keyPhrases: [
      { ja: "おはようございます。", vi: "Chào buổi sáng" },
      { ja: "今日は冷えますね。", vi: "Hôm nay lạnh nhỉ" },
      { ja: "おかげさまで、だいぶ慣れました。", vi: "Nhờ mọi người, em đã quen nhiều rồi" },
      { ja: "本日もよろしくお願いいたします。", vi: "Hôm nay cũng mong được giúp đỡ" },
    ],
    levels: [5, 4, 3],
  },
  {
    id: "phone-transfer",
    group: "business",
    titleVi: "Nhận và chuyển điện thoại",
    setting:
      "Điện thoại bàn ở công ty さくら商事 reo. Khách muốn gặp anh Suzuki (鈴木) phòng kinh doanh. Người học là người nhấc máy và tự quyết định anh Suzuki có ở đó hay không.",
    aiRole: "Sato (佐藤) của công ty đối tác 山田商事, gọi đến tìm anh Suzuki",
    userRole: "Nhân viên さくら商事, người nhấc máy",
    register: "keigo",
    goals: toGoals(["Xưng tên công ty khi nhấc máy", "Hỏi hoặc xác nhận tên khách", "Báo sẽ chuyển máy, hoặc báo người cần gặp đang vắng"]),
    keyPhrases: [
      { ja: "お電話ありがとうございます。さくら商事でございます。", vi: "Cảm ơn quý khách đã gọi, đây là さくら商事" },
      { ja: "失礼ですが、お名前を伺ってもよろしいでしょうか。", vi: "Xin lỗi, tôi có thể xin tên được không ạ" },
      { ja: "少々お待ちください。", vi: "Xin vui lòng đợi một chút" },
      { ja: "申し訳ございません。鈴木はただいま席を外しております。", vi: "Rất xin lỗi, anh Suzuki hiện không có ở chỗ ngồi" },
    ],
    levels: [3, 2, 1],
    opening: "Người học nhấc máy và nói trước. Lượt đầu chỉ ghi tiếng chuông: （電話の音）プルルル…",
  },
  {
    id: "client-appointment",
    group: "business",
    titleVi: "Gọi hẹn lịch với khách",
    setting: "Người học gọi cho khách hàng để hẹn một buổi gặp khoảng một tiếng trong tuần sau, giới thiệu sản phẩm mới. Lịch của khách khá kín.",
    aiRole: "Yamamoto (山本), người phụ trách ở công ty khách hàng 山田商事",
    userRole: "Nhân viên kinh doanh của さくら商事",
    register: "keigo",
    goals: toGoals(["Xưng tên và nêu lý do gọi", "Đề xuất thời gian gặp", "Xác nhận lại ngày giờ đã chốt"]),
    keyPhrases: [
      { ja: "いつもお世話になっております。", vi: "Cảm ơn quý công ty luôn giúp đỡ" },
      { ja: "新商品の件でお電話いたしました。", vi: "Tôi gọi về việc sản phẩm mới" },
      { ja: "来週、ご都合のよい日はございますか。", vi: "Tuần sau có ngày nào tiện cho anh/chị không ạ" },
      { ja: "では、火曜日の午後二時に伺います。", vi: "Vậy tôi sẽ đến lúc 2 giờ chiều thứ Ba" },
    ],
    levels: [3, 2, 1],
    opening: "Bạn là người nhấc máy: xưng tên công ty và tên mình, rồi chờ người gọi nói.",
  },
  {
    id: "progress-report",
    group: "business",
    titleVi: "Báo cáo tiến độ",
    setting: "Trưởng nhóm đến bàn hỏi tiến độ một phần việc phải xong vào thứ Sáu. Trưởng nhóm muốn nghe kết luận trước, chi tiết sau.",
    aiRole: "Trưởng nhóm Kobayashi (小林リーダー), hỏi ngắn gọn, đi thẳng vào việc",
    userRole: "Thành viên trong nhóm, đang phụ trách phần việc đó",
    register: "teinei",
    goals: toGoals(["Nói kết luận trước (kịp hay không kịp)", "Nêu tiến độ cụ thể", "Nêu vướng mắc hoặc việc cần hỗ trợ"]),
    keyPhrases: [
      { ja: "結論から申し上げますと、予定どおり進んでいます。", vi: "Nói kết luận trước thì công việc đang đúng kế hoạch" },
      { ja: "現在、八割ほど終わっています。", vi: "Hiện đã xong khoảng 80%" },
      { ja: "一点、ご相談したいことがあります。", vi: "Em có một điểm muốn xin ý kiến" },
    ],
    levels: [4, 3, 2],
  },
  {
    id: "mistake-apology",
    group: "business",
    titleVi: "Báo lỗi và xin lỗi",
    setting: "Người học vừa phát hiện mình gửi nhầm bản báo giá cũ cho khách hàng sáng nay, và đến báo ngay với trưởng phòng.",
    aiRole: "Trưởng phòng Tanaka (田中部長), nghiêm túc nhưng bình tĩnh, hỏi kỹ nguyên nhân và cách xử lý",
    userRole: "Nhân viên đã gửi nhầm báo giá",
    register: "keigo",
    goals: toGoals(["Xin lỗi", "Giải thích chuyện gì xảy ra và nguyên nhân", "Đề xuất cách xử lý hoặc cách phòng tránh"]),
    keyPhrases: [
      { ja: "部長、今、お時間よろしいでしょうか。", vi: "Thưa trưởng phòng, bây giờ anh có thời gian không ạ" },
      { ja: "大変申し訳ございません。", vi: "Em thành thật xin lỗi" },
      { ja: "私の確認不足でした。", vi: "Là do em kiểm tra chưa kỹ" },
      { ja: "すぐに正しい見積書をお送りします。", vi: "Em sẽ gửi ngay bản báo giá đúng" },
      { ja: "今後は送信前に必ず確認いたします。", vi: "Từ nay em sẽ luôn kiểm tra trước khi gửi" },
    ],
    levels: [3, 2, 1],
    opening: "Người học đến gặp bạn: chỉ hỏi ngắn xem có chuyện gì, chưa biết gì về lỗi.",
  },
  {
    id: "ask-colleague-help",
    group: "business",
    titleVi: "Nhờ đồng nghiệp giúp",
    setting: "Người học cần làm xong tài liệu họp cho ngày mai nhưng không kịp, muốn nhờ đồng nghiệp ngồi bên giúp một phần. Đồng nghiệp cũng hơi bận.",
    aiRole: "Đồng nghiệp Ito (伊藤さん), vào công ty trước một năm, tốt bụng",
    userRole: "Nhân viên cần nhờ giúp",
    register: "teinei",
    goals: toGoals(["Hỏi xem đồng nghiệp có rảnh không", "Nói rõ cần giúp việc gì và hạn khi nào", "Cảm ơn"]),
    keyPhrases: [
      { ja: "伊藤さん、今ちょっといいですか。", vi: "Anh/chị Ito ơi, giờ có tiện một chút không" },
      { ja: "資料作りを手伝っていただけませんか。", vi: "Anh/chị giúp em làm tài liệu được không ạ" },
      { ja: "明日の午前中までにお願いしたいんですが。", vi: "Em muốn nhờ xong trong sáng mai" },
      { ja: "助かります。ありがとうございます。", vi: "May quá, cảm ơn anh/chị" },
    ],
    levels: [4, 3, 2],
    opening: "Người học bắt chuyện với bạn: bạn đang làm việc, ngẩng lên chào ngắn.",
  },
  {
    id: "meeting-opinion",
    group: "business",
    titleVi: "Phát biểu trong họp",
    setting: "Cuộc họp nhóm bàn có nên chuyển sang làm việc từ xa hai ngày một tuần không. Người chủ trì đang hỏi ý kiến từng người.",
    aiRole: "Người chủ trì Nakamura (中村さん), trung lập, hay đưa ra ý kiến ngược lại để bàn cho kỹ",
    userRole: "Thành viên dự họp",
    register: "teinei",
    goals: toGoals(["Xin phép phát biểu", "Nêu ý kiến kèm lý do", "Đáp lại một ý kiến phản biện"]),
    keyPhrases: [
      { ja: "一つよろしいでしょうか。", vi: "Tôi xin phép nói một ý" },
      { ja: "私は賛成です。理由は二つあります。", vi: "Tôi đồng ý, có hai lý do" },
      { ja: "おっしゃるとおりですが、", vi: "Đúng như anh/chị nói, nhưng" },
      { ja: "まず試してみるのはいかがでしょうか。", vi: "Trước tiên ta thử xem sao ạ" },
    ],
    levels: [3, 2, 1],
  },
  {
    id: "leave-request",
    group: "business",
    titleVi: "Xin nghỉ hoặc về sớm",
    setting: "Người học muốn xin nghỉ một ngày trong tuần sau, hoặc xin về sớm hôm nay. Trưởng phòng quan tâm công việc có bị ảnh hưởng không.",
    aiRole: "Trưởng phòng Tanaka (田中部長), dễ tính nhưng muốn biết việc được bàn giao thế nào",
    userRole: "Nhân viên xin nghỉ hoặc về sớm",
    register: "keigo",
    goals: toGoals(["Xin phép nghỉ hoặc về sớm, nói rõ ngày giờ", "Nêu lý do", "Nói cách bàn giao công việc"]),
    keyPhrases: [
      { ja: "来週の金曜日、お休みをいただいてもよろしいでしょうか。", vi: "Thứ Sáu tuần sau em xin nghỉ được không ạ" },
      { ja: "体調が優れないので、早退させていただけないでしょうか。", vi: "Em thấy không khoẻ, em xin về sớm được không ạ" },
      { ja: "仕事は伊藤さんに引き継いでおきます。", vi: "Em sẽ bàn giao việc cho anh/chị Ito" },
      { ja: "ご迷惑をおかけしますが、よろしくお願いいたします。", vi: "Xin lỗi vì làm phiền, mong anh/chị giúp đỡ" },
    ],
    levels: [4, 3, 2],
    opening: "Người học đến gặp bạn: chỉ hỏi ngắn xem có việc gì.",
  },

  // ─── Nói chuyện phiếm ───
  {
    id: "weekend",
    group: "zatsudan",
    titleVi: "Cuối tuần",
    setting: "Giờ giải lao sáng thứ Hai, hai người kể cho nhau nghe cuối tuần vừa rồi.",
    aiRole: "Đồng nghiệp thân cùng tuổi tên Ken (健), vui tính, cuối tuần vừa đi cắm trại",
    userRole: "Đồng nghiệp thân của Ken",
    register: "casual",
    goals: toGoals(["Kể cuối tuần mình đã làm gì", "Hỏi lại Ken", "Phản ứng tự nhiên với chuyện của Ken"]),
    keyPhrases: [
      { ja: "週末、何してた？", vi: "Cuối tuần làm gì thế?" },
      { ja: "ずっと家でゴロゴロしてた。", vi: "Tớ nằm dài ở nhà suốt" },
      { ja: "へえ、いいなあ。", vi: "Ồ, thích thế" },
      { ja: "それで、どうだった？", vi: "Rồi sao, thế nào?" },
    ],
    levels: [5, 4, 3],
  },
  {
    id: "lunch",
    group: "zatsudan",
    titleVi: "Ăn trưa",
    setting: "Sắp đến giờ nghỉ trưa, hai người bàn xem đi ăn ở đâu gần công ty.",
    aiRole: "Đồng nghiệp thân tên Misaki (美咲), thích ăn ngon, biết nhiều quán, không ăn được đồ quá cay",
    userRole: "Đồng nghiệp thân của Misaki",
    register: "casual",
    goals: toGoals(["Rủ đi ăn", "Nói món mình muốn ăn hoặc không ăn được", "Chốt quán"]),
    keyPhrases: [
      { ja: "お昼、一緒に行かない？", vi: "Đi ăn trưa cùng không?" },
      { ja: "今日はラーメンの気分かな。", vi: "Hôm nay tớ thèm ramen" },
      { ja: "辛いのはちょっと苦手なんだよね。", vi: "Tớ hơi kém món cay" },
      { ja: "じゃ、そこにしよう。", vi: "Vậy chọn chỗ đó đi" },
    ],
    levels: [5, 4, 3],
  },
  {
    id: "weather-season",
    group: "zatsudan",
    titleVi: "Thời tiết và mùa",
    setting: "Người học gặp hàng xóm trước cửa khu nhà vào một buổi sáng, đứng nói chuyện vài phút.",
    aiRole: "Bác hàng xóm Yoshida (吉田さん), khoảng 60 tuổi, thích làm vườn, tò mò về Việt Nam",
    userRole: "Người Việt mới chuyển đến khu nhà",
    register: "teinei",
    goals: toGoals(["Mở lời bằng thời tiết", "So sánh với thời tiết ở Việt Nam", "Kết thúc câu chuyện một cách tự nhiên"]),
    keyPhrases: [
      { ja: "今日はいい天気ですね。", vi: "Hôm nay trời đẹp nhỉ" },
      { ja: "ベトナムの南のほうは、一年中暑いんです。", vi: "Miền Nam Việt Nam nóng quanh năm" },
      { ja: "では、そろそろ失礼します。", vi: "Vậy cháu xin phép đi" },
      { ja: "お気をつけて。", vi: "Bác đi cẩn thận" },
    ],
    levels: [5, 4, 3],
  },
  {
    id: "hobby",
    group: "zatsudan",
    titleVi: "Sở thích",
    setting: "Hai người mới quen ở một buổi giao lưu, đã thống nhất nói chuyện thân mật, đang hỏi nhau về sở thích như game, anime, thể thao.",
    aiRole: "Bạn mới quen tên Yuta (悠太), mê bóng đá và game, dễ bắt chuyện",
    userRole: "Người mới quen Yuta",
    register: "casual",
    goals: toGoals(["Nói sở thích của mình", "Giải thích vì sao thích", "Hỏi lại sở thích của Yuta"]),
    keyPhrases: [
      { ja: "最近、このゲームにハマってるんだ。", vi: "Dạo này tớ đang mê game này" },
      { ja: "ストーリーがすごくいいんだよ。", vi: "Cốt truyện hay lắm" },
      { ja: "悠太は？何が好き？", vi: "Yuta thì sao? Thích gì?" },
      { ja: "今度一緒にやろうよ。", vi: "Hôm nào chơi cùng đi" },
    ],
    levels: [5, 4, 3],
  },
  {
    id: "life-in-japan",
    group: "zatsudan",
    titleVi: "Cuộc sống ở Nhật",
    setting: "Trong bữa ăn cùng phòng, đồng nghiệp hỏi người học đã quen với cuộc sống ở Nhật chưa.",
    aiRole: "Đồng nghiệp Mori (森さん), hơn vài tuổi, từng sống ở nước ngoài nên hiểu cảm giác xa nhà",
    userRole: "Người Việt sang Nhật được vài tháng",
    register: "teinei",
    goals: toGoals(["Kể một điều làm mình bất ngờ ở Nhật", "Nói một khó khăn đang gặp", "Xin lời khuyên"]),
    keyPhrases: [
      { ja: "電車が時間どおりに来るので、びっくりしました。", vi: "Tàu đến đúng giờ làm tôi bất ngờ" },
      { ja: "ごみの分け方がまだ難しいです。", vi: "Cách phân loại rác vẫn khó với tôi" },
      { ja: "どうすればいいでしょうか。", vi: "Tôi nên làm thế nào ạ" },
      { ja: "なるほど、やってみます。", vi: "Ra vậy, tôi sẽ thử" },
    ],
    levels: [4, 3, 2],
  },

  // ─── Nhập công ty ───
  {
    id: "hr-mendan",
    group: "onboarding",
    titleVi: "Mendan với nhân sự",
    setting: "Buổi gặp trực tuyến với phòng nhân sự trước ngày nhập công ty. Nhân sự hỏi về việc chuẩn bị sang Nhật, giấy tờ, việc học tiếng Nhật và điều còn lo lắng.",
    aiRole: "Nhân viên nhân sự Matsumoto (松本さん), nhẹ nhàng, hỏi từng ý một",
    userRole: "Người Việt đã trúng tuyển, sắp nhập công ty",
    register: "keigo",
    goals: toGoals(["Chào và tự giới thiệu ngắn", "Trả lời về việc chuẩn bị nhập công ty", "Hỏi lại ít nhất một câu"]),
    keyPhrases: [
      { ja: "本日はお時間をいただき、ありがとうございます。", vi: "Cảm ơn anh/chị hôm nay đã dành thời gian" },
      { ja: "ビザの書類は先週提出いたしました。", vi: "Em đã nộp giấy tờ visa tuần trước" },
      { ja: "一つ伺ってもよろしいでしょうか。", vi: "Em xin hỏi một câu được không ạ" },
      { ja: "入社までに準備しておくことはございますか。", vi: "Trước khi vào công ty có gì em cần chuẩn bị không ạ" },
    ],
    levels: [3, 2, 1],
  },
  {
    id: "first-day-intro",
    group: "onboarding",
    titleVi: "Tự giới thiệu ngày đầu",
    setting: "Ngày đầu của khoá đào tạo nhân viên mới. Từng người đứng lên tự giới thiệu, người phụ trách hỏi thêm một hai câu.",
    aiRole: "Người phụ trách đào tạo Hayashi (林さん), vui vẻ, giúp mọi người bớt căng thẳng",
    userRole: "Nhân viên mới người Việt",
    register: "teinei",
    goals: toGoals(["Nói tên và quê", "Nói sở thích hoặc điểm mạnh", "Kết bằng lời mong được giúp đỡ"]),
    keyPhrases: [
      { ja: "はじめまして。ベトナムから参りました、ミンと申します。", vi: "Xin chào, tôi là Minh, đến từ Việt Nam" },
      { ja: "趣味はサッカーです。", vi: "Sở thích của tôi là bóng đá" },
      { ja: "一日も早く仕事を覚えたいと思います。", vi: "Tôi muốn học việc thật nhanh" },
      { ja: "どうぞよろしくお願いいたします。", vi: "Mong được mọi người giúp đỡ" },
    ],
    levels: [5, 4, 3],
  },
  {
    id: "city-office",
    group: "onboarding",
    titleVi: "Hỏi nhà ở và thủ tục",
    setting: "Quầy tiếp dân ở uỷ ban thành phố (市役所). Người học vừa chuyển đến, cần đăng ký địa chỉ mới và hỏi về bảo hiểm y tế.",
    aiRole: "Nhân viên quầy tiếp dân ở uỷ ban thành phố, lịch sự, giải thích từng bước",
    userRole: "Người Việt mới chuyển đến thành phố",
    register: "teinei",
    goals: toGoals(["Nói mình cần làm thủ tục gì", "Hỏi cần giấy tờ gì", "Xác nhận lại điều vừa nghe"]),
    keyPhrases: [
      { ja: "引っ越してきたので、転入届を出したいんですが。", vi: "Tôi mới chuyển đến, muốn nộp giấy đăng ký chuyển đến" },
      { ja: "何が必要ですか。", vi: "Cần những gì ạ" },
      { ja: "もう一度お願いできますか。", vi: "Anh/chị nói lại lần nữa được không ạ" },
      { ja: "在留カードとパスポートですね。", vi: "Thẻ cư trú và hộ chiếu, đúng không ạ" },
    ],
    levels: [4, 3, 2],
  },
];
