Pod::Spec.new do |s|
  s.name = 'SpotrWorkout'
  s.version = '0.1.0'
  s.summary = 'Spotr iOS workout integration'
  s.homepage = 'https://github.com/GreatUniHack26/spotr'
  s.license = { :type => 'MIT' }
  s.author = 'Spotr'
  s.source = { :git => 'https://github.com/GreatUniHack26/spotr.git' }
  s.platform = :ios, '16.2'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
  s.swift_version = '5.9'
end
