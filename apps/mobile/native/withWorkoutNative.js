const fs = require('node:fs');
const path = require('node:path');
const { IOSConfig, withInfoPlist, withXcodeProject } = require('expo/config-plugins');
const withAppleTargets = require('@bacons/apple-targets/app.plugin');

module.exports = config => {
  const enabled = process.env.SPOTR_IOS_ENABLE_LIVE_ACTIVITY === '1';
  if (enabled) {
    config = withAppleTargets(config);
    config = withInfoPlist(config, mod => {
      mod.modResults.NSSupportsLiveActivities = true;
      return mod;
    });
  }
  return withXcodeProject(config, mod => {
    const project = mod.modResults;
    const projectName = mod.modRequest.projectName;
    const name = 'StartWorkoutIntent.swift';
    fs.copyFileSync(path.join(__dirname, name), path.join(mod.modRequest.platformProjectRoot, projectName, name));
    IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
      filepath: `${projectName}/${name}`,
      groupName: projectName,
      project,
      targetUuid: IOSConfig.XcodeUtils.getApplicationNativeTarget({ project, projectName }).uuid,
    });
    return mod;
  });
};
