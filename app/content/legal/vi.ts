import type { LegalBuilder, LegalSection } from './types'

const LEGAL_UPDATED_AT = '7 tháng 9, 2026'

export const buildViLegalDocuments: LegalBuilder = (contactEmail, siteName = 'EasyTV') => {
  const SITE_NAME = siteName
  const CONTACT = contactEmail ? `email ${contactEmail}` : 'thông tin liên hệ được công bố trên nền tảng này'

  const termsDocument = {
    title: 'Thỏa thuận dịch vụ người dùng',
    updatedAt: LEGAL_UPDATED_AT,
    intro: [
      `Chào mừng bạn đến với ${SITE_NAME}. ${SITE_NAME} là nền tảng sáng tạo video và đa phương tiện bằng AI, cung cấp website và các dịch vụ trực tuyến liên quan (sau đây gọi là “Nền tảng” hoặc “chúng tôi”).`,
      'Khi đăng ký, đăng nhập hoặc sử dụng Nền tảng, bạn xác nhận đã đọc và đồng ý với Thỏa thuận này. Nếu không đồng ý, hãy ngừng sử dụng.',
    ],
    sections: [
      {
        title: '1. Phạm vi',
        paragraphs: [
          `Thỏa thuận này áp dụng cho việc đăng ký, đăng nhập, sáng tạo, đăng tải, lưu trữ, chia sẻ và các hành vi liên quan khác của bạn trên ${SITE_NAME}.`,
          'Chính sách quyền riêng tư, Quy tắc sử dụng tính năng AI và các quy tắc khác do Nền tảng công bố là một phần của Thỏa thuận này.',
        ],
      },
      {
        title: '2. Dịch vụ',
        paragraphs: [
          'Nền tảng cung cấp khả năng tạo, chỉnh sửa và quản lý văn bản, hình ảnh, video, âm thanh với sự hỗ trợ của AI. Tính năng thực tế lấy theo sản phẩm.',
          'Nội dung do AI tạo ra vốn không chắc chắn. Chúng tôi không bảo đảm tính chính xác, đầy đủ, phù hợp mục đích hay không xâm phạm quyền. Bạn tự đánh giá và chịu rủi ro khi sử dụng.',
          'Chúng tôi có thể điều chỉnh, nâng cấp, tạm dừng hoặc chấm dứt một số tính năng và thông báo bằng thông báo hoặc thông báo trong sản phẩm.',
        ],
      },
      {
        title: '3. Tài khoản và bảo mật',
        items: [
          'Đăng ký bằng thông tin trung thực, hợp pháp, hợp lệ và giữ cho dữ liệu chính xác.',
          'Bạn tự bảo quản tài khoản và thông tin đăng nhập, chịu thiệt hại do bảo quản không đúng.',
          'Không chuyển nhượng, cho mượn, cho thuê hoặc bán tài khoản khi chưa được Nền tảng cho phép.',
          `Khi tài khoản bất thường hoặc bị chiếm dụng, hãy liên hệ chúng tôi qua ${CONTACT}.`,
        ],
      },
      {
        title: '4. Quy tắc sử dụng',
        paragraphs: ['Khi dùng Nền tảng, bạn không được:'],
        items: [
          'Vi phạm pháp luật, chính sách quản lý hoặc trật tự, đạo đức công cộng;',
          'Phát tán thông tin bất hợp pháp, độc hại, bạo lực, khủng bố, khiêu dâm, cờ bạc, lừa đảo;',
          'Xâm phạm quyền sở hữu trí tuệ, quyền hình ảnh, quyền riêng tư, danh dự và quyền hợp pháp khác của người khác;',
          'Tạo hoặc phát tán deepfake có thể gây hiểu nhầm cho công chúng, hoặc không gắn nhãn nội dung do AI tạo theo luật;',
          'Tấn công, thu thập dữ liệu, can thiệp vận hành, hoặc vượt hạn mức để lấy dữ liệu trái phép;',
          'Gian lận, đăng ký hàng loạt, tiêu hao tài nguyên tính toán ác ý hoặc phá rối trật tự Nền tảng.',
        ],
      },
      {
        title: '5. Nội dung và sở hữu trí tuệ',
        subsections: [
          {
            title: '5.1 Nội dung của bạn',
            paragraphs: [
              'Quyền sở hữu trí tuệ đối với nội dung bạn tải lên, nhập, đăng hoặc tạo ra (gồm prompt, tư liệu tham chiếu, kết quả) được xác định theo luật áp dụng và thỏa thuận giữa các bên.',
              'Để cung cấp lưu trữ, hiển thị, tạo, chuyển mã, sao lưu và kiểm tra an toàn, bạn cấp cho chúng tôi giấy phép hạn chế, không độc quyền, toàn cầu, miễn phí, chỉ để vận hành Nền tảng và cải thiện dịch vụ, không ảnh hưởng quyền của bạn theo luật.',
            ],
          },
          {
            title: '5.2 Nội dung của Nền tảng',
            paragraphs: [
              'Giao diện, phần mềm, nhãn hiệu, tài liệu, mẫu do chúng tôi nắm quyền được pháp luật bảo hộ. Không sao chép, sửa, phát tán hoặc dùng cho mục đích thương mại khi chưa có phép bằng văn bản.',
            ],
          },
        ],
      },
      {
        title: '6. Nội dung do AI tạo',
        paragraphs: [
          'Dùng tính năng AI phải tuân thủ Quy tắc sử dụng tính năng AI; nguồn prompt và tư liệu tham chiếu phải hợp pháp.',
          'Không dùng nội dung đã tạo trực tiếp cho y tế, pháp lý, tài chính và các tình huống cần chứng chỉ chuyên môn mà không có người kiểm tra.',
          'Khi đăng tải hoặc dùng thương mại, hãy gắn nhãn rõ nội dung do AI tạo theo luật và tự chịu trách nhiệm.',
        ],
      },
      {
        title: '7. Tính năng trả phí và quyền ảo',
        paragraphs: [
          'Một số tính năng cần mua hội viên, điểm, gói tính toán hoặc quyền ảo khác. Giá và quy tắc theo trang mua.',
          'Quyền ảo nói chung không chuyển nhượng, không đổi tiền mặt. Không hoàn tiền trừ khi luật bắt buộc hoặc Nền tảng nêu rõ.',
          'Nếu tài khoản bị hạn chế vì vi phạm Thỏa thuận, việc xử lý quyền ảo theo quy tắc Nền tảng và pháp luật.',
        ],
      },
      {
        title: '8. Quyền riêng tư',
        paragraphs: [
          'Chúng tôi coi trọng bảo vệ thông tin cá nhân. Chi tiết xem Chính sách quyền riêng tư.',
        ],
      },
      {
        title: '9. Thay đổi và chấm dứt dịch vụ',
        items: [
          'Dịch vụ có thể gián đoạn hoặc chậm vì bảo trì, nâng cấp, sự cố, bất khả kháng. Chúng tôi sẽ cố gắng khôi phục.',
          'Nếu bạn vi phạm Thỏa thuận, chúng tôi có quyền cảnh báo, hạn chế tính năng, xóa nội dung, tạm dừng hoặc chấm dứt dịch vụ.',
          'Bạn có thể yêu cầu xóa tài khoản qua cài đặt hoặc hỗ trợ. Sau khi xóa, thông tin cá nhân được xử lý theo Chính sách quyền riêng tư.',
        ],
      },
      {
        title: '10. Miễn trừ trách nhiệm',
        paragraphs: [
          'Trong phạm vi luật cho phép, Nền tảng được cung cấp “nguyên trạng”, không bảo đảm luôn sẵn sàng, không lỗi hay phù hợp mục đích cụ thể.',
          'Chúng tôi không chịu trách nhiệm pháp lý đối với thiệt hại do nội dung người dùng, kết quả AI, dịch vụ bên thứ ba, sự cố mạng hoặc bất khả kháng, trừ khi luật có quy định khác.',
          'Tổng trách nhiệm bồi thường của chúng tôi không vượt quá số phí bạn thực tế đã trả trong mười hai tháng trước tranh chấp (nếu chưa trả thì 100 nhân dân tệ), trừ khi luật có quy định khác.',
        ],
      },
      {
        title: '11. Sửa đổi Thỏa thuận',
        paragraphs: [
          'Chúng tôi có thể sửa Thỏa thuận và thông báo bằng thông báo. Tiếp tục sử dụng được coi là chấp nhận. Nếu không đồng ý, hãy ngừng dùng và xóa tài khoản.',
        ],
      },
      {
        title: '12. Luật áp dụng và giải quyết tranh chấp',
        paragraphs: [
          'Thỏa thuận này áp dụng pháp luật vùng lục địa Trung Quốc.',
          'Tranh chấp nên được thương lượng thiện chí; nếu không xong, có thể đưa ra tòa án có thẩm quyền.',
        ],
      },
      {
        title: '13. Liên hệ',
        paragraphs: [
          `Nếu có thắc mắc, hãy liên hệ chúng tôi qua ${CONTACT}.`,
        ],
      },
    ] satisfies LegalSection[],
  }

  const privacyDocument = {
    title: 'Chính sách quyền riêng tư',
    updatedAt: LEGAL_UPDATED_AT,
    intro: [
      `${SITE_NAME} coi trọng việc bảo vệ thông tin cá nhân của bạn. Chúng tôi xử lý thông tin theo nguyên tắc hợp pháp, chính đáng, cần thiết và trung thực, đồng thời áp dụng biện pháp bảo mật hợp lý.`,
      `Sử dụng ${SITE_NAME} nghĩa là bạn đồng ý với Chính sách này. Hãy đọc kỹ trước khi dùng.`,
    ],
    sections: [
      {
        title: '1. Thông tin chúng tôi thu thập',
        subsections: [
          {
            title: '1.1 Thông tin bạn chủ động cung cấp',
            items: [
              'Tài khoản: email, mã xác minh, mật khẩu (lưu mã hóa), biệt danh, ảnh đại diện, v.v.;',
              'Xác minh đăng nhập: ủy quyền bên thứ ba (như WeChat), thông tin xác minh khi gắn email;',
              'Sáng tạo: prompt, tư liệu tham chiếu, dữ liệu dự án, phản hồi;',
              'Giao dịch: đơn hàng, nạp và tiêu, thông tin hóa đơn (nếu bạn yêu cầu);',
              'Hỗ trợ: cách liên hệ và mô tả vấn đề khi bạn liên hệ chúng tôi.',
            ],
          },
          {
            title: '1.2 Thông tin thu thập tự động',
            items: [
              'Thiết bị và nhật ký: địa chỉ IP, loại trình duyệt, hệ điều hành, thời gian truy cập, trang đã xem, nhật ký sự cố;',
              'Cookie và tương tự: duy trì đăng nhập, giao diện, thống kê;',
              'Hành vi: lần nhấn tính năng, loại tác vụ tạo, để cải thiện trải nghiệm và bảo mật.',
            ],
          },
        ],
      },
      {
        title: '2. Cách chúng tôi dùng thông tin',
        items: [
          'Cung cấp và cải thiện quản lý tài khoản, tạo nội dung, lưu trữ;',
          'Xác minh danh tính, kiểm soát rủi ro và phát hiện bất thường;',
          'Xử lý đơn hàng, thanh toán và yêu cầu hỗ trợ;',
          'Gửi thông báo dịch vụ, cảnh báo bảo mật và thông tin sản phẩm bạn đồng ý nhận;',
          'Thống kê ẩn danh để tối ưu trải nghiệm;',
          'Tuân thủ pháp luật và phối hợp điều tra hợp pháp của cơ quan có thẩm quyền.',
        ],
      },
      {
        title: '3. Chia sẻ và tiết lộ',
        paragraphs: [
          'Chúng tôi không bán thông tin cá nhân của bạn. Chỉ có thể chia sẻ hoặc tiết lộ trong các trường hợp sau:',
        ],
        items: [
          'Có sự đồng ý rõ ràng của bạn;',
          'Chia sẻ với đối tác cần thiết như đám mây, thanh toán, email, sức mạnh tính toán AI, chỉ cho mục đích nêu trong Chính sách này;',
          'Khi sáp nhập, mua lại cần chuyển thông tin, bên kế thừa vẫn bị ràng buộc bởi Chính sách này;',
          'Để thực hiện nghĩa vụ pháp lý, bảo vệ người dùng hoặc an toàn công cộng;',
          'Dữ liệu đã khử định danh, không nhận diện được cá nhân, dùng cho thống kê hoặc phân tích.',
        ],
      },
      {
        title: '4. Cookie và công nghệ tương tự',
        paragraphs: [
          'Chúng tôi dùng Cookie, Local Storage, v.v. để lưu trạng thái đăng nhập và giao diện. Bạn có thể xóa hoặc từ chối Cookie, nhưng một số tính năng có thể không dùng được.',
        ],
      },
      {
        title: '5. Lưu trữ và bảo mật',
        items: [
          'Thông tin cá nhân được lưu tại lục địa Trung Quốc. Chuyển xuyên biên giới sẽ xin đồng ý hoặc hoàn tất thủ tục theo luật.',
          'Chúng tôi chỉ giữ thông tin trong thời hạn cần thiết cho mục đích đã nêu, trừ khi luật quy định khác.',
          'Chúng tôi dùng truyền mã hóa, kiểm soát truy cập, v.v. Hãy bảo quản thông tin đăng nhập cẩn thận.',
          'Khi xảy ra sự cố bảo mật, chúng tôi sẽ thông báo theo luật và khắc phục.',
        ],
      },
      {
        title: '6. Quyền của bạn',
        paragraphs: [
          'Trong phạm vi luật cho phép, bạn có thể xem, sao chép, sửa, xóa, hủy tài khoản, rút đồng ý qua cài đặt hoặc email.',
          `Liên hệ chúng tôi qua ${CONTACT}. Sau khi xác minh danh tính, chúng tôi sẽ phản hồi trong thời hạn hợp lý.`,
        ],
      },
      {
        title: '7. Người chưa thành niên',
        paragraphs: [
          `${SITE_NAME} chủ yếu dành cho người lớn. Người chưa thành niên hãy dùng dưới sự hướng dẫn của người giám hộ.`,
          'Nếu phát hiện đã thu thập thông tin người chưa thành niên mà không có sự đồng ý của người giám hộ, chúng tôi sẽ xóa sớm.',
        ],
      },
      {
        title: '8. Cập nhật chính sách',
        paragraphs: [
          'Chúng tôi có thể cập nhật Chính sách này. Thay đổi lớn sẽ được nêu trên website. Tiếp tục sử dụng sau khi cập nhật được coi là chấp nhận.',
        ],
      },
      {
        title: '9. Liên hệ',
        paragraphs: [
          `Câu hỏi về quyền riêng tư xin liên hệ qua ${CONTACT}.`,
        ],
      },
    ] satisfies LegalSection[],
  }

  const aiGuidelinesDocument = {
    title: 'Quy tắc sử dụng tính năng AI',
    updatedAt: LEGAL_UPDATED_AT,
    intro: [
      `${SITE_NAME} cung cấp tạo và chỉnh sửa văn bản, hình ảnh, video, âm thanh bằng AI. Hãy đọc và tuân thủ Quy tắc này trước khi dùng.`,
      'Quy tắc này bổ sung Thỏa thuận dịch vụ người dùng. Vi phạm có thể dẫn tới xóa nội dung, hạn chế tính năng hoặc khóa tài khoản.',
    ],
    sections: [
      {
        title: '1. Phạm vi áp dụng',
        paragraphs: [
          `Áp dụng cho mọi tính năng AI trên ${SITE_NAME}, gồm văn bản thành video, ảnh thành video, tạo ảnh, tạo văn bản, xử lý âm thanh, quy trình trên canvas, sáng tạo Agent, v.v.`,
          'Dùng các khả năng trên qua web hoặc cách kết nối khác đều chịu Quy tắc này.',
        ],
      },
      {
        title: '2. Nguyên tắc',
        items: [
          'Hợp pháp, tuân thủ luật áp dụng;',
          'Không tạo thông tin giả, tin đồn hoặc nội dung gây hiểu nhầm cho công chúng;',
          'Không xâm phạm sở hữu trí tuệ, quyền hình ảnh, quyền riêng tư, danh dự của người khác;',
          'Không tạo nội dung đe dọa an toàn con người, kích động bạo lực, kỳ thị, thù hận hoặc hại người chưa thành niên;',
          'Khi đăng nội dung AI ra bên ngoài, phải gắn nhãn rõ theo luật.',
        ],
      },
      {
        title: '3. Mục đích bị cấm',
        paragraphs: ['Không dùng tính năng AI cho các hành vi sau, gồm nhưng không giới hạn:'],
        items: [
          'Tạo, phát tán thông tin bất hợp pháp khiêu dâm, cờ bạc, ma túy, khủng bố;',
          'Giả giọng, hình ảnh hoặc danh tính người khác để lừa đảo, bắt nạt mạng hoặc vu khống;',
          'Tạo nội dung xâm phạm nhãn hiệu, bản quyền, bằng sáng chế hoặc bí mật thương mại;',
          'Dùng nhân vật, phim, nhạc, nhãn hiệu được bảo hộ mà chưa được phép;',
          'Phát tán lời khuyên y tế, tài chính chưa kiểm chứng, hoặc phá rối trật tự công cộng;',
          'Né chính sách an toàn nội dung, hoặc tạo hàng loạt spam, quảng cáo, mã độc;',
          'Chuyển bán thương mại trái phép năng lực Nền tảng hoặc dùng để huấn luyện mô hình cạnh tranh (trừ khi có thỏa thuận bằng văn bản).',
        ],
      },
      {
        title: '4. Tư liệu và ủy quyền',
        items: [
          'Tư liệu tham chiếu tải lên phải do bạn tạo, đã được phép hoặc được dùng hợp pháp;',
          'Dùng hình ảnh, giọng nói và đặc điểm nhận diện của người khác phải được ủy quyền (trừ khi luật quy định khác);',
          'Không tải tư liệu chứa thông tin cá nhân nhạy cảm, bí mật nhà nước hoặc nội dung riêng tư chưa được phép;',
          'Bạn phải bảo đảm prompt, tư liệu và kết quả không vi phạm thỏa thuận bên thứ ba hoặc quy tắc Nền tảng.',
        ],
      },
      {
        title: '5. Dùng nội dung đã tạo',
        items: [
          'Nội dung do AI tạo chỉ mang tính tham khảo, không đại diện quan điểm Nền tảng;',
          'Khi đăng trên mạng xã hội, quảng cáo, tin tức, hãy thêm nhãn như “do AI tạo”;',
          'Không giả nội dung AI là quay thật hoặc sáng tác hoàn toàn bằng tay;',
          'Trước khi dùng cho tuyên truyền công cộng, tư pháp, y tế quan trọng, phải có người duyệt và hỏi chuyên gia.',
        ],
      },
      {
        title: '6. Kiểm duyệt',
        paragraphs: [
          'Chúng tôi có thể kiểm tra đầu vào và đầu ra bằng máy và chọn mẫu thủ công, có quyền không tạo, không lưu hoặc hạn chế hiển thị nội dung nghi vi phạm.',
          'Khi nhận khiếu nại hoặc yêu cầu quản lý, sẽ xóa, chặn, hạn chế tài khoản theo luật.',
        ],
      },
      {
        title: '7. Trách nhiệm',
        paragraphs: [
          'Bạn chịu trách nhiệm pháp lý về nội dung và hậu quả khi dùng tính năng AI. Nếu vi phạm dẫn tới khiếu nại của bên thứ ba hoặc thiệt hại cho Nền tảng, bạn phải bồi thường.',
          'Nền tảng không bảo đảm tính hợp pháp, chính xác của đầu ra AI. Hãy tự đánh giá rủi ro trước khi đăng hoặc dùng.',
        ],
      },
      {
        title: '8. Cập nhật quy tắc',
        paragraphs: [
          'Chúng tôi có thể cập nhật Quy tắc này và công bố trên website. Hãy thường xuyên xem phiên bản mới nhất.',
        ],
      },
      {
        title: '9. Liên hệ',
        paragraphs: [
          `Thắc mắc về Quy tắc hoặc khiếu nại xâm phạm quyền, hãy liên hệ qua ${CONTACT}, kèm cách liên hệ, liên kết nội dung và giải thích.`,
        ],
      },
    ] satisfies LegalSection[],
  }

  return { termsDocument, privacyDocument, aiGuidelinesDocument }
}
