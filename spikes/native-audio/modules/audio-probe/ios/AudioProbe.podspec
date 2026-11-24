Pod::Spec.new do |s|
  s.name           = 'AudioProbe'
  s.version        = '1.0.0'
  s.summary        = 'Spotr MVP-065 native audio feasibility probe'
  s.description    = 'Level-only microphone capture probe for background/locked-screen feasibility (no audio is stored).'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '26.0'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
