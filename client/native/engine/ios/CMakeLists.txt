cmake_minimum_required(VERSION 3.8)

set(CMAKE_SYSTEM_NAME iOS)
set(APP_NAME "TengdaBase"  CACHE STRING "Project Name")

project(${APP_NAME} CXX)

set(CC_PROJECT_DIR ${CMAKE_CURRENT_LIST_DIR})
set(CC_UI_RESOURCES)
set(CC_PROJ_SOURCES)
set(CC_ASSET_FILES)
set(CC_COMMON_SOURCES)
set(CC_ALL_SOURCES)

include(${CC_PROJECT_DIR}/../common/CMakeLists.txt)
set(EXECUTABLE_NAME ${APP_NAME}-mobile)

# 我们自己的原生代码：脚本和原生之间的桥（docs/04 第 5 节）
list(APPEND CC_PROJ_SOURCES
    ${CC_PROJECT_DIR}/SceneDelegate.h
    ${CC_PROJECT_DIR}/SceneDelegate.mm
    ${CC_PROJECT_DIR}/game/GameBridge.h
    ${CC_PROJECT_DIR}/game/GameBridge.mm
)

cc_ios_before_target(${EXECUTABLE_NAME})
add_executable(${EXECUTABLE_NAME} ${CC_ALL_SOURCES})
cc_ios_after_target(${EXECUTABLE_NAME})

# 各语言的应用名（<语言>.lproj/InfoPlist.strings，tools/native/apply.mjs 按 game.json 生成）。
# Cocos 的模板只把 Base.lproj 里的启动屏和 Localizable.strings 打进包；列进资源表又会被摊平到包根目录、同名文件互相覆盖，
# 所以构建完（签名之前）按目录拷进 .app。GAME_LPROJ 由 apply.mjs 改写
# 构建完往 .app 里拷东西一律走 game_copy_into_app：拷到 Xcode 正在打的那个 App（copy-into-app.sh）。
# 不能直接拷到 $<TARGET_BUNDLE_DIR>：归档（IPA）时 App 不在那里，归档里就缺文件（fishsort 1.0.0（4）因此缺 Firebase 配置、启动即崩）
function(game_copy_into_app src rel)
    add_custom_command(TARGET ${EXECUTABLE_NAME} POST_BUILD
        COMMAND /bin/sh "${CC_PROJECT_DIR}/copy-into-app.sh" "$<TARGET_BUNDLE_DIR:${EXECUTABLE_NAME}>" "${src}" "${rel}")
endfunction()
set(GAME_LPROJ Base en zh-Hans zh-Hant ja ko de fr es pt-BR it ru tr)
foreach(d ${GAME_LPROJ})
    game_copy_into_app("${CC_PROJECT_DIR}/${d}.lproj/InfoPlist.strings" "${d}.lproj/InfoPlist.strings")
endforeach()
# 隐私清单（App Store 要求：用到 UserDefaults、文件时间、开机时间这几类 API 要写明理由）：同样构建完拷进 .app 根目录
game_copy_into_app("${CC_PROJECT_DIR}/PrivacyInfo.xcprivacy" "PrivacyInfo.xcprivacy")

# Xcode 27 的 libc++ 不许特化 std::is_floating_point 等（引擎带的 enoki/half.h 这么做了），这条诊断默认是错误，降成警告
foreach(t cocos_engine ${EXECUTABLE_NAME})
    if(TARGET ${t})
        target_compile_options(${t} PRIVATE -Wno-invalid-specialization)
    endif()
endforeach()

# Cocos 3.8.8 预编译的 libwebp.a 成员没按 8 字节对齐，Xcode 27 的新链接器会丢掉它们、链接失败。
# ./package.sh 选择 iOS 时 用 Xcode 的 libtool 重新打包一份对齐的放到 sdk/libwebp/（不进仓库），这里把引擎的 webp 目标指过去
if(TARGET webp AND EXISTS ${CC_PROJECT_DIR}/sdk/libwebp/libwebp.a)
    set_target_properties(webp PROPERTIES IMPORTED_LOCATION ${CC_PROJECT_DIR}/sdk/libwebp/libwebp.a)
endif()

# 只做 iPhone 版（docs/06 第 3 节），在 iPad 上按 iPhone 比例运行
set_target_properties(${EXECUTABLE_NAME} PROPERTIES XCODE_ATTRIBUTE_TARGETED_DEVICE_FAMILY "1")

# 云存档（iCloud 键值存储，docs/01 4.13）：签上 game.entitlements 里的 iCloud 权限。
# GAME_CLOUD 由 tools/native/apply.mjs 按 game.json 的 ios.cloudSave 改写；关掉时不签，脚本那头也没有云存档
set(GAME_CLOUD OFF)
if(GAME_CLOUD)
    set_target_properties(${EXECUTABLE_NAME} PROPERTIES XCODE_ATTRIBUTE_CODE_SIGN_ENTITLEMENTS "${CC_PROJECT_DIR}/game.entitlements")
endif()

# 内购（StoreKit，系统框架，GameBridge.mm 的 GameStore）：一直链；有没有内购由脚本按 platform.json 的 iap 决定发不发事件
target_link_libraries(${EXECUTABLE_NAME} "-framework StoreKit")

# 第三方 SDK：./package.sh 选择 iOS 时下载到 sdk/（不进仓库），都是 xcframework。CMake 3.24 不能直接链 xcframework，
# 按真机 / 模拟器分别指到各自的切片目录（GAME_FRAMEWORKS 收集要链的，最后统一设搜索路径）。没下载的不链，桥里按没有这项功能编译
set(GAME_SDK_DIR ${CC_PROJECT_DIR}/sdk)
set(GAME_FRAMEWORKS "")

# Google Mobile Ads + UMP。game.json 关了广告（GAME_ADS OFF）时不链
# GAME_ADS 由 tools/native/apply.mjs 按 game.json 的 ads.enabled 改写
set(GAME_ADS ON)
if(GAME_ADS AND EXISTS ${GAME_SDK_DIR}/GoogleMobileAds.xcframework)
    list(APPEND GAME_FRAMEWORKS ${GAME_SDK_DIR}/GoogleMobileAds.xcframework ${GAME_SDK_DIR}/UserMessagingPlatform.xcframework)
    target_link_libraries(${EXECUTABLE_NAME}
        "-framework GoogleMobileAds"
        "-framework UserMessagingPlatform"
        "-framework AppTrackingTransparency"
        "-framework JavaScriptCore"
        "-framework StoreKit"
        "-framework WebKit"
    )
endif()

# Firebase Analytics（统计）：sdk/firebase/ 是 Firebase.zip 里 FirebaseAnalytics 那一组（不含 GoogleAppMeasurementIdentitySupport，不读 IDFA）。
# 链上时把 GoogleService-Info.plist（本项目自己的 Firebase 项目，还没建；没有这个文件就不链）拷进 .app 根目录；静态库自带的隐私清单（<名字>_Privacy.bundle）
# 也拷进 .app 根目录（Firebase 的 README 用「Embed & Sign」做到这一步，CMake 生成的工程没有，只能这样拷）
set(GAME_FIREBASE_DIR ${GAME_SDK_DIR}/firebase)
if(EXISTS ${GAME_FIREBASE_DIR}/FirebaseAnalytics.xcframework AND EXISTS ${CC_PROJECT_DIR}/GoogleService-Info.plist)
    file(GLOB GAME_FIREBASE_FWS LIST_DIRECTORIES true "${GAME_FIREBASE_DIR}/*.xcframework")
    foreach(fw ${GAME_FIREBASE_FWS})
        get_filename_component(name ${fw} NAME_WE)
        list(APPEND GAME_FRAMEWORKS ${fw})
        target_link_libraries(${EXECUTABLE_NAME} "-framework ${name}")
        file(GLOB GAME_PRIVACY_BUNDLE LIST_DIRECTORIES true "${fw}/ios-arm64/${name}.framework/*_Privacy.bundle")
        foreach(b ${GAME_PRIVACY_BUNDLE})
            get_filename_component(bname ${b} NAME)
            game_copy_into_app("${b}" "${bname}")
        endforeach()
    endforeach()
    # Firebase 各框架 module.modulemap 里声明的系统库（.mm 里 #import 不会自动链）
    target_link_libraries(${EXECUTABLE_NAME}
        "-framework Security"
        "-framework SystemConfiguration"
        "-lsqlite3"
        "-lz"
        "-lc++"
    )
    game_copy_into_app("${CC_PROJECT_DIR}/GoogleService-Info.plist" "GoogleService-Info.plist")
endif()

if(GAME_FRAMEWORKS)
    set(GAME_DEVICE_PATHS "")
    set(GAME_SIM_PATHS "")
    foreach(fw ${GAME_FRAMEWORKS})
        file(GLOB GAME_DEVICE_SLICE LIST_DIRECTORIES true "${fw}/ios-arm64")
        file(GLOB GAME_SIM_SLICE LIST_DIRECTORIES true "${fw}/ios-*simulator")
        list(APPEND GAME_DEVICE_PATHS ${GAME_DEVICE_SLICE})
        list(APPEND GAME_SIM_PATHS ${GAME_SIM_SLICE})
    endforeach()
    string(REPLACE ";" " " GAME_DEVICE_PATHS "${GAME_DEVICE_PATHS}")
    string(REPLACE ";" " " GAME_SIM_PATHS "${GAME_SIM_PATHS}")
    set_target_properties(${EXECUTABLE_NAME} PROPERTIES
        XCODE_ATTRIBUTE_FRAMEWORK_SEARCH_PATHS[sdk=iphoneos*] "$(inherited) ${GAME_DEVICE_PATHS}"
        XCODE_ATTRIBUTE_FRAMEWORK_SEARCH_PATHS[sdk=iphonesimulator*] "$(inherited) ${GAME_SIM_PATHS}"
    )
    # 广告 SDK 和 Firebase 里都有 Swift 代码：工程里没有 Swift 文件，Xcode 不会自动链 Swift 运行时，手动加搜索路径和三个兼容库
    # （CMake 3.24 在 Xcode 27 下 enable_language(Swift) 找不到编译器，只能这样）
    set_target_properties(${EXECUTABLE_NAME} PROPERTIES
        XCODE_ATTRIBUTE_LIBRARY_SEARCH_PATHS "$(inherited) $(SDKROOT)/usr/lib/swift $(TOOLCHAIN_DIR)/usr/lib/swift/$(PLATFORM_NAME)"
        XCODE_ATTRIBUTE_LD_RUNPATH_SEARCH_PATHS "$(inherited) /usr/lib/swift @executable_path/Frameworks"
    )
    target_link_libraries(${EXECUTABLE_NAME}
        "-lswiftCompatibility51"
        "-lswiftCompatibility56"
        "-lswiftCompatibilityConcurrency"
        "-ObjC"
    )
endif()
