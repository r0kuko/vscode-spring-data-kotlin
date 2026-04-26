请你参考 vscode-kotlin-test-adapter 和其他插件项目，完成当前 vscode-spring-data-kotlin 插件。

这个插件主要有如下功能：
1. 提升在 vscode 中使用 spring data + kotlin 的体验，比如我举个例子，我最希望兼容的是 JPA 的功能，比如 findXxxx 这种 JPA 查询范式的方法，一方面要有语法检查，可以提示用户某个 JPA 方法可能会有问题，另一方面也要有语法智能补全，比如自动根据实体 column 来推断方法之类的，
2. 参考其他项目，创建 sample/ 测试项目，里面包含一个多模块的 spring data + kotlin 项目，里面有一些实体类和 repository 类，来展示插件的功能。同时要在 .vscode/launch.json 里配置好可以直接调试运行的 launch 配置，来展示插件的功能。
3. 插件的 logo 也是使用脚本去生成，复用 jetbrains spring repository icon，然后用脚本右下角来个 kotlin logo 什么的。
4. 以下是几个可以使用的贴图素材地址，可以考虑作为方法级的 gutter icon。
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/count.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/count_dark.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/delete.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/delete_dark.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/update.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/update_dark.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/customRepositoryMethod.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/customRepositoryMethod_dark.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/findCollection.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/findCollection_dark.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/findInstance.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/findInstance_dark.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/modifyingRepositoryMethod.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/modifyingRepositoryMethod_dark.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/projection.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/projection_dark.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/queryMethod.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/queryMethod_dark.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/repository.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/repository_dark.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/save.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/save_dark.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/transientEntityAttribute.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/transientEntityAttribute_dark.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/update.svg
https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data/update_dark.svg