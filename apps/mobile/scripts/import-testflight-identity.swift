import Foundation
import Security

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}

guard CommandLine.arguments.count == 3,
      let password = ProcessInfo.processInfo.environment["APPLE_DIST_P12_PASSWORD"],
      let data = FileManager.default.contents(atPath: CommandLine.arguments[1]) else {
    fail("Could not read the .p12 or its password.")
}

var keychain: SecKeychain?
guard SecKeychainOpen(CommandLine.arguments[2], &keychain) == errSecSuccess, let keychain else {
    fail("Could not open the temporary signing keychain.")
}
let options = [
    kSecImportExportPassphrase as String: password,
    kSecImportExportKeychain as String: keychain,
] as CFDictionary
var identities: CFArray?
let status = SecPKCS12Import(data as CFData, options, &identities)
guard status == errSecSuccess else {
    fail("Could not import the .p12 into the temporary keychain (OSStatus \(status)); check the file and password.")
}
