allprojects {
    repositories {
        google()
        mavenCentral()
    }
}

val newBuildDir: Directory =
    rootProject.layout.buildDirectory
        .dir("../../build")
        .get()
rootProject.layout.buildDirectory.value(newBuildDir)

subprojects {
    val newSubprojectBuildDir: Directory = newBuildDir.dir(project.name)
    project.layout.buildDirectory.value(newSubprojectBuildDir)
}
// The video decoder (fvp) is downloaded at build time. Pinned to one release with its checksum, like
// the desktop builds: its default is a moving nightly from a mirror that often stalls.
subprojects {
    if (name == "fvp") {
        pluginManager.withPlugin("com.android.library") {
            extensions.configure(com.android.build.gradle.LibraryExtension::class.java) {
                defaultConfig.externalNativeBuild.cmake.arguments(
                    "-DFVP_DEPS_URL=https://github.com/wang-bin/mdk-sdk/releases/download/v0.41.0",
                    "-DFVP_DEPS_SHA256=4e75c5bf59be2ad9c29765ed1032505fd7a745a9687cc0ed593f1b2f7b12b3f9",
                )
            }
        }
    }
}

subprojects {
    project.evaluationDependsOn(":app")
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}
