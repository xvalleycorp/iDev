// Chạy bài thử trong VS Code ở chế độ thường, nơi hộp xác nhận hiện thật.
exports.activate = () => { if (process.env.IDEV_TEST_SCRIPT) require(process.env.IDEV_TEST_SCRIPT).run() }
