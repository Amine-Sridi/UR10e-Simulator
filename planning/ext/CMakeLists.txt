cmake_minimum_required(VERSION 3.18)
project(lazyprm LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 17)
find_package(Python 3.10 COMPONENTS Interpreter Development.Module REQUIRED)
execute_process(COMMAND "${Python_EXECUTABLE}" -m nanobind --cmake_dir OUTPUT_STRIP_TRAILING_WHITESPACE OUTPUT_VARIABLE nanobind_ROOT)
find_package(nanobind CONFIG REQUIRED)
execute_process(COMMAND "${Python_EXECUTABLE}" -c "import ompl, os; print(os.path.dirname(ompl.__file__))"
                OUTPUT_STRIP_TRAILING_WHITESPACE OUTPUT_VARIABLE OMPL_PY_DIR)

nanobind_add_module(_lazyprm lazyprm.cpp)
target_include_directories(_lazyprm PRIVATE ${OMPL_INCLUDE} ${CMAKE_CURRENT_BINARY_DIR}/include ${EXTRA_INCLUDES})
target_link_libraries(_lazyprm PRIVATE ${OMPL_PY_DIR}/libompl.so)
set_target_properties(_lazyprm PROPERTIES BUILD_RPATH ${OMPL_PY_DIR})
file(WRITE ${CMAKE_CURRENT_BINARY_DIR}/include/ompl/config.h
  "#pragma once\n#define OMPL_VERSION \"2.0.3\"\n#define OMPL_MAJOR_VERSION 2\n#define OMPL_MINOR_VERSION 0\n#define OMPL_PATCH_VERSION 3\n"
  "#define OMPL_VERSION_VALUE 2000003\n#define OMPL_HAVE_FLANN 0\n#define OMPL_HAVE_SPOT 0\n#define OMPL_HAVE_NUMPY 0\n")
