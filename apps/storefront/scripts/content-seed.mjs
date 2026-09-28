/**
 * Demo content that does not come from the product import: shop details,
 * menus, pages, blog posts, collection copy and the Theme Customizer wiring
 * from docs/DEMO-STORE.md ("Wire the collections into the theme").
 * Consumed by scripts/build-seed.mjs.
 */
const CDN = 'https://cdn.hstatic.net/files/200001193703/file/';
const img = (name) => `${CDN}chatgpt_image_aug_30__2026_at_${name}.png`;

export const shop = {
  name: 'Aura Fashion',
  description: 'Trang phục tối giản cho mỗi ngày — thiết kế chỉn chu, bền đẹp theo thời gian.',
  email: 'hello@yourstore.com',
  phone: '1900 1234',
  address: '123 Nguyễn Trãi, Quận 1, TP. Hồ Chí Minh',
  currency: 'VND',
  money_format: '{{amount_no_decimals_with_comma_separator}}₫',
  money_with_currency_format: '{{amount_no_decimals_with_comma_separator}}₫ VND',
};

/** Overrides applied on top of settings_schema defaults + settings_data.json. */
export const settingsOverrides = {
  // Homepage product tabs
  ptabs_tab1_collection: 'hang-moi-ve',
  ptabs_tab2_collection: 'hot-products',
  ptabs_tab3_collection: 'onsale',
  // Category tiles — images fall back to each collection's first product
  cat1_collection: 'ao-nu',
  cat2_collection: 'dam-vay',
  cat3_collection: 'quan-nam',
  cat4_collection: 'phu-kien',
  // Collection showcase
  show1_collection: 'dam-vay',
  show2_collection: 'quan-nam',
  show3_collection: 'phu-kien',
  // Shop the look
  stl_image: img('01_47_48_am'),
  stl_pin1_product: 'ao-blazer-may-do-xam-than',
  stl_pin1_x: '48', stl_pin1_y: '32',
  stl_pin2_product: 'quan-au-may-do-camel',
  stl_pin2_x: '52', stl_pin2_y: '68',
  stl_pin3_product: 'giay-da-loafer-nau-tram',
  stl_pin3_x: '44', stl_pin3_y: '90',
  // Product page sources
  pdp_fbt_collection: 'frontpage',
  pdp_related_collection: 'frontpage',
  // Menus
  main_menu: 'main-menu',
  footer_menu_policy: 'chinh-sach',
  footer_menu_quick: 'lien-ket-nhanh',
  coll_category_menu: 'danh-muc',
};

export const extraCollections = [
  { handle: 'frontpage', title: 'Trang chủ' },
  { handle: 'onsale', title: 'Sản phẩm khuyến mãi', description: 'Ưu đãi có hạn cho những thiết kế được yêu thích nhất.' },
  { handle: 'hot-products', title: 'Sản phẩm nổi bật', description: 'Những món đồ bán chạy nhất mùa này.' },
  { handle: 'ao-nu', title: 'Áo Nữ', description: 'Áo thun, sơ mi lụa, blazer và áo khoác — nền tảng cho tủ đồ tối giản.' },
  { handle: 'dam-vay', title: 'Đầm & Váy', description: 'Đầm lụa, maxi và chân váy cho cả ngày đi làm lẫn cuối tuần.' },
  { handle: 'quan-nam', title: 'Quần & Trang Phục Nam', description: 'Sơ mi, blazer, quần âu và jeans cho quý ông hiện đại.' },
  { handle: 'quan-nu', title: 'Quần & Trang Phục Nữ', description: 'Quần âu ống suông và may đo, tôn dáng thanh lịch.' },
  { handle: 'phu-kien', title: 'Túi xách & Phụ kiện', description: 'Túi da, giày sneaker và loafer hoàn thiện mọi set đồ.' },
  // Automated collection: every product tagged "new" (DEMO-STORE.md).
  { handle: 'hang-moi-ve', title: 'Hàng mới về', description: 'Những thiết kế vừa cập bến.', rule_tags: ['new'] },
];

export const menus = [
  {
    handle: 'main-menu',
    title: 'Menu chính',
    links: [
      { title: 'Hàng mới về', url: '/collections/hang-moi-ve' },
      {
        title: 'Nữ',
        url: '/collections/ao-nu',
        links: [
          { title: 'Áo', url: '/collections/ao-nu', links: [
            { title: 'Áo thun', url: '/collections/ao-nu/ao-thun' },
            { title: 'Áo sơ mi', url: '/collections/ao-nu/ao-so-mi' },
            { title: 'Áo khoác', url: '/collections/ao-nu/ao-khoac' },
          ] },
          { title: 'Quần', url: '/collections/quan-nu', links: [
            { title: 'Quần âu', url: '/collections/quan-nu/quan-au' },
          ] },
          { title: 'Đầm & Váy', url: '/collections/dam-vay', links: [
            { title: 'Đầm', url: '/collections/dam-vay/dam' },
            { title: 'Chân váy', url: '/collections/dam-vay/chan-vay' },
          ] },
        ],
      },
      {
        title: 'Nam',
        url: '/collections/quan-nam',
        links: [
          { title: 'Áo', url: '/collections/quan-nam', links: [
            { title: 'Áo sơ mi', url: '/collections/quan-nam/ao-so-mi' },
            { title: 'Áo khoác', url: '/collections/quan-nam/ao-khoac' },
          ] },
          { title: 'Quần', url: '/collections/quan-nam', links: [
            { title: 'Quần âu', url: '/collections/quan-nam/quan-au' },
            { title: 'Quần jeans', url: '/collections/quan-nam/quan-jeans' },
          ] },
        ],
      },
      { title: 'Phụ kiện', url: '/collections/phu-kien', links: [
        { title: 'Túi xách', url: '/collections/phu-kien/tui-xach' },
        { title: 'Giày', url: '/collections/phu-kien/giay' },
      ] },
      { title: 'Giảm giá', url: '/collections/onsale' },
      { title: 'Tin tức', url: '/blogs/news' },
    ],
  },
  {
    handle: 'danh-muc',
    title: 'Danh mục sản phẩm',
    links: [
      { title: 'Tất cả sản phẩm', url: '/collections/all' },
      { title: 'Hàng mới về', url: '/collections/hang-moi-ve' },
      { title: 'Áo Nữ', url: '/collections/ao-nu' },
      { title: 'Đầm & Váy', url: '/collections/dam-vay' },
      { title: 'Quần & Trang Phục Nữ', url: '/collections/quan-nu' },
      { title: 'Quần & Trang Phục Nam', url: '/collections/quan-nam' },
      { title: 'Túi xách & Phụ kiện', url: '/collections/phu-kien' },
      { title: 'Giảm giá', url: '/collections/onsale' },
    ],
  },
  {
    handle: 'chinh-sach',
    title: 'Chính sách',
    links: [
      { title: 'Chính sách đổi trả', url: '/pages/chinh-sach-doi-tra' },
      { title: 'Chính sách bảo mật', url: '/pages/chinh-sach-bao-mat' },
      { title: 'Điều khoản dịch vụ', url: '/pages/dieu-khoan-dich-vu' },
    ],
  },
  {
    handle: 'lien-ket-nhanh',
    title: 'Liên kết nhanh',
    links: [
      { title: 'Giới thiệu', url: '/pages/about-us' },
      { title: 'Tất cả sản phẩm', url: '/collections/all' },
      { title: 'Tin tức', url: '/blogs/news' },
      { title: 'Liên hệ', url: '/pages/lien-he' },
      { title: 'Tìm kiếm', url: '/search' },
    ],
  },
  {
    handle: 'footer',
    title: 'Footer',
    links: [
      { title: 'Tìm kiếm', url: '/search' },
      { title: 'Giới thiệu', url: '/pages/about-us' },
      { title: 'Liên hệ', url: '/pages/lien-he' },
    ],
  },
];

const policy = (sections) =>
  sections.map(([h, body]) => `<p><strong>${h}</strong></p>\n${body.map((b) => `<p>${b}</p>`).join('\n')}`).join('\n');

export const pages = [
  {
    handle: 'lien-he',
    title: 'Liên hệ',
    template_suffix: 'contact',
    content: '<p>Bạn cần tư vấn size, kiểm tra đơn hàng hay hợp tác? Để lại lời nhắn, chúng tôi phản hồi trong vòng 24 giờ làm việc.</p>',
  },
  {
    handle: 'about-us',
    title: 'Giới thiệu',
    template_suffix: 'about',
    content:
      '<p>Aura ra đời từ một ý tưởng giản dị: quần áo đẹp nhất là những món bạn mặc nhiều lần nhất.</p>' +
      '<p>Mỗi thiết kế được chọn lọc chất liệu tự nhiên, đường may kép và phom dáng vượt thời gian — để tủ đồ của bạn ít hơn nhưng tốt hơn.</p>' +
      '<p>Chúng tôi làm việc trực tiếp với các xưởng may tại TP. Hồ Chí Minh, kiểm soát từng khâu từ sợi vải đến nếp gấp cuối cùng trước khi giao đến tay bạn.</p>',
  },
  {
    handle: 'chinh-sach-doi-tra',
    title: 'Chính sách đổi trả',
    template_suffix: 'policy',
    content: policy([
      ['1. Điều kiện đổi trả', ['Sản phẩm còn nguyên tem mác, chưa qua sử dụng, giặt tẩy.', 'Thời hạn đổi trả trong vòng 7 ngày kể từ ngày nhận hàng.']],
      ['2. Sản phẩm không áp dụng', ['Đồ lót, phụ kiện cá nhân và sản phẩm trong chương trình xả kho.']],
      ['3. Quy trình đổi trả', ['Liên hệ hotline 1900 1234 hoặc email hello@yourstore.com kèm mã đơn hàng.', 'Đóng gói sản phẩm và gửi về địa chỉ cửa hàng. Chúng tôi xử lý trong 2–3 ngày làm việc.']],
      ['4. Hoàn tiền', ['Tiền được hoàn qua chuyển khoản trong vòng 5 ngày làm việc sau khi nhận lại sản phẩm.']],
    ]),
  },
  {
    handle: 'chinh-sach-bao-mat',
    title: 'Chính sách bảo mật',
    template_suffix: 'policy',
    content: policy([
      ['1. Thông tin thu thập', ['Họ tên, email, số điện thoại và địa chỉ giao hàng khi bạn đặt hàng hoặc đăng ký tài khoản.']],
      ['2. Mục đích sử dụng', ['Xử lý đơn hàng, chăm sóc khách hàng và gửi thông tin ưu đãi khi bạn đồng ý nhận tin.']],
      ['3. Bảo mật thông tin', ['Mật khẩu được mã hoá một chiều. Chúng tôi không chia sẻ thông tin của bạn cho bên thứ ba ngoài đơn vị vận chuyển.']],
      ['4. Quyền của khách hàng', ['Bạn có thể yêu cầu xem, chỉnh sửa hoặc xoá dữ liệu cá nhân bất kỳ lúc nào qua email hỗ trợ.']],
    ]),
  },
  {
    handle: 'dieu-khoan-dich-vu',
    title: 'Điều khoản dịch vụ',
    template_suffix: 'policy',
    content: policy([
      ['1. Giới thiệu', ['Khi truy cập website, bạn đồng ý với các điều khoản dưới đây.']],
      ['2. Giá và thanh toán', ['Giá niêm yết đã bao gồm VAT. Chúng tôi hỗ trợ thanh toán khi nhận hàng (COD) và chuyển khoản.']],
      ['3. Giao hàng', ['Giao hàng toàn quốc trong 2–4 ngày làm việc. Miễn phí vận chuyển cho đơn từ 500.000₫.']],
      ['4. Thay đổi điều khoản', ['Điều khoản có thể được cập nhật mà không cần báo trước; phiên bản mới có hiệu lực ngay khi đăng tải.']],
    ]),
  },
  { handle: 'wishlist', title: 'Sản phẩm yêu thích', template_suffix: 'wishlist', content: '' },
];

export const blogs = [{ handle: 'news', title: 'Tin tức', comments_enabled: true }];

export const articles = [
  {
    blog: 'news',
    handle: '5-cach-phoi-blazer-cho-nang-cong-so',
    title: '5 cách phối blazer cho nàng công sở',
    author: 'Aura Studio',
    image_url: img('01_28_17_am'),
    tags: ['Phối đồ', 'Công sở'],
    published_at: '2026-09-20T02:00:00Z',
    excerpt: 'Một chiếc blazer dáng rộng có thể đi cùng bạn từ phòng họp đến buổi hẹn cuối tuần.',
    content:
      '<p>Một chiếc blazer dáng rộng có thể đi cùng bạn từ phòng họp đến buổi hẹn cuối tuần. Bí quyết nằm ở món đồ bạn chọn mặc bên trong.</p>' +
      '<p><strong>1. Blazer + áo thun basic</strong></p><p>Công thức an toàn nhất: áo thun trắng, quần âu ống suông và giày loafer.</p>' +
      '<p><strong>2. Blazer + đầm slip</strong></p><p>Khoác blazer ngoài đầm lụa để cân bằng giữa mềm mại và sắc sảo.</p>' +
      '<p><strong>3. Blazer + jeans</strong></p><p>Phù hợp cho thứ Sáu thoải mái ở văn phòng.</p>',
  },
  {
    blog: 'news',
    handle: 'bi-quyet-chon-ao-so-mi-lua',
    title: 'Bí quyết chọn áo sơ mi lụa bền đẹp',
    author: 'Lena Bao',
    image_url: img('01_46_18_am'),
    tags: ['Chất liệu'],
    published_at: '2026-09-12T02:00:00Z',
    excerpt: 'Lụa đẹp nhưng khó chiều. Đây là những điều cần kiểm tra trước khi mua.',
    content:
      '<p>Lụa đẹp nhưng khó chiều. Đây là những điều cần kiểm tra trước khi mua.</p>' +
      '<p><strong>Kiểm tra độ rủ</strong></p><p>Lụa tốt rủ tự nhiên, không bị cứng ở vai và cổ tay.</p>' +
      '<p><strong>Giặt đúng cách</strong></p><p>Giặt tay bằng nước lạnh, phơi trong bóng râm và ủi ở nhiệt độ thấp.</p>',
  },
  {
    blog: 'news',
    handle: 'tu-do-toi-gian-10-mon',
    title: 'Tủ đồ tối giản chỉ với 10 món',
    author: 'Aura Studio',
    image_url: img('01_49_15_am'),
    tags: ['Phối đồ', 'Tối giản'],
    published_at: '2026-09-03T02:00:00Z',
    excerpt: 'Ít hơn nhưng tốt hơn: 10 món đồ đủ để phối hơn 30 set cho cả tháng.',
    content:
      '<p>Ít hơn nhưng tốt hơn: 10 món đồ đủ để phối hơn 30 set cho cả tháng.</p>' +
      '<p><strong>Nền tảng</strong></p><p>2 áo thun basic, 1 sơ mi lụa, 1 áo len cổ tròn.</p>' +
      '<p><strong>Điểm nhấn</strong></p><p>1 blazer, 1 trench coat, 1 đầm slip.</p>' +
      '<p><strong>Hoàn thiện</strong></p><p>1 quần âu, 1 chân váy midi, 1 đôi giày da.</p>',
  },
];
